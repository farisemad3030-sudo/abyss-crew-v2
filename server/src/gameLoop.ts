import {
  GamePhase,
  getTaskDefinition,
  isPlayablePhase,
  SABOTAGE_COOLDOWN_MS,
  SERVER_TICK_MS,
  SHIP_MAP,
  SPEED_BOOST_MULTIPLIER,
  stepPlayerPhysics,
  transitionPhase,
  type TaskResultEvent,
  type WorldSnapshot,
} from '@abyss/shared';
import type { ManagedRoom, RoomManager } from './roomManager.js';
import { applyIntegrityChange, evaluatePhase1Outcome } from './taskEngine.js';
import { stepBossFight } from './bossEngine.js';

export interface GameLoopCallbacks {
  onSnapshot: (roomCode: string, snapshot: WorldSnapshot) => void;
  onRoomStateChanged: (roomCode: string) => void;
  onTaskTimeout: (socketId: string, result: TaskResultEvent, playerId: string, roomCode: string) => void;
  onPrivateUpdate?: (roomCode: string, playerId: string) => void;
  onPlayerNotice?: (socketId: string, notice: { type: 'info' | 'warn'; message: string }) => void;
  onRoomNotice?: (roomCode: string, notice: { type: 'info' | 'warn'; message: string }) => void;
}

export function stepRoomSimulation(
  managed: ManagedRoom,
  dt: number,
  now = Date.now()
): {
  snapshot: WorldSnapshot;
  phaseChanged: boolean;
  sabotageCompletedTaskId: number | null;
  sabotageCancelled: boolean;
  bossNotice?: string;
  timeouts: Array<{ playerId: string; taskId: number; isFake: boolean }>;
} {
  managed.tick += 1;
  let phaseChanged = false;
  let sabotageCompletedTaskId: number | null = null;
  let sabotageCancelled = false;
  let bossNotice: string | undefined;
  const timeouts: Array<{ playerId: string; taskId: number; isFake: boolean }> = [];

  if (managed.state.phase === GamePhase.PLAYING) {
    // 1. Round timer countdown
    managed.state.timeLeftSec = Math.max(0, managed.state.timeLeftSec - dt);

    // 2. Check active task timeouts authoritatively
    for (const [playerId, tasks] of managed.tasks.entries()) {
      for (const task of tasks) {
        if (task.status === 'active' && task.deadlineAt !== null && now >= task.deadlineAt) {
          task.status = 'pending';
          task.startedAt = null;
          task.deadlineAt = null;
          const player = managed.state.players.find((p) => p.id === playerId);
          if (player && player.workingTaskId === task.taskId) {
            player.workingTaskId = null;
          }
          if (!task.isFake) {
            const def = getTaskDefinition(task.taskId);
            if (def) {
              const updated = applyIntegrityChange(managed.state.integrity, -def.penalty);
              managed.state.integrity = updated.integrity;
              managed.state.floodLevel = updated.floodLevel;
            }
          }
          timeouts.push({ playerId, taskId: task.taskId, isFake: task.isFake });
        }
      }
    }

    // 2b. Check Saboteur sabotage channel (interrupted if Saboteur moves)
    const chTaskId = managed.saboteurCooldowns.channelTaskId;
    const chEndsAt = managed.saboteurCooldowns.channelEndsAt;
    if (chTaskId !== null && chEndsAt !== null && managed.saboteurId) {
      const sabInput = managed.inputs.get(managed.saboteurId);
      const sabPlayer = managed.state.players.find((p) => p.id === managed.saboteurId);
      const moved = Boolean(
        sabInput && (Math.abs(sabInput.moveX) > 0.15 || Math.abs(sabInput.moveY) > 0.15)
      );
      if (!sabPlayer || sabPlayer.isSpectator || moved) {
        managed.saboteurCooldowns.channelTaskId = null;
        managed.saboteurCooldowns.channelEndsAt = null;
        if (sabPlayer && sabPlayer.workingTaskId === chTaskId) sabPlayer.workingTaskId = null;
        sabotageCancelled = true;
      } else if (now >= chEndsAt) {
        managed.saboteurCooldowns.channelTaskId = null;
        managed.saboteurCooldowns.channelEndsAt = null;
        managed.saboteurCooldowns.sabotageEndsAt = now + SABOTAGE_COOLDOWN_MS;
        if (sabPlayer.workingTaskId === chTaskId) sabPlayer.workingTaskId = null;
        if (!managed.state.sabotagedTaskIds.includes(chTaskId)) {
          managed.state.sabotagedTaskIds.push(chTaskId);
          const def = getTaskDefinition(chTaskId);
          managed.saboteurActions.push(`💣 خرّب مهمة: ${def?.nameAr ?? `#${chTaskId}`}`);
        }
        sabotageCompletedTaskId = chTaskId;
      }
    }

    // 3. Check win/loss outcome
    const outcome = evaluatePhase1Outcome(managed.state, managed.saboteurId);
    if (outcome) {
      outcome.saboteurActions = [...managed.saboteurActions];
      managed.state.phase = transitionPhase(managed.state.phase, GamePhase.GAME_OVER);
      managed.state.gameOver = outcome;
      phaseChanged = true;
    }
  } else if (managed.state.phase === GamePhase.BOSS_FIGHT && managed.state.boss) {
    const bossStep = stepBossFight(managed.state, dt, now);
    if (bossStep.notice) bossNotice = bossStep.notice;
    if (bossStep.outcome) {
      bossStep.outcome.saboteurActions = [...managed.saboteurActions];
      managed.state.phase = transitionPhase(managed.state.phase, GamePhase.GAME_OVER);
      managed.state.gameOver = bossStep.outcome;
      phaseChanged = true;
    }
  }

  const speedBoostActive =
    managed.state.speedBoostEndsAt !== null && now < managed.state.speedBoostEndsAt;
  if (!speedBoostActive && managed.state.speedBoostEndsAt !== null) {
    managed.state.speedBoostEndsAt = null;
  }
  const speedMultiplier = speedBoostActive ? SPEED_BOOST_MULTIPLIER : 1;

  const blackoutActive =
    managed.state.blackoutEndsAt !== null && now < managed.state.blackoutEndsAt;
  if (!blackoutActive && managed.state.blackoutEndsAt !== null) {
    managed.state.blackoutEndsAt = null;
  }

  // 4. Step player & bot physics
  for (const player of managed.state.players) {
    let moveX = 0;
    let moveY = 0;

    if (
      player.workingTaskId !== null ||
      (managed.state.boss && managed.state.boss.grabbedPlayerId === player.id)
    ) {
      // Freeze player at console or while grabbed by octopus tentacle
      moveX = 0;
      moveY = 0;
    } else if (player.isBot) {
      let botState = managed.botTimers.get(player.id);
      if (!botState || managed.tick >= botState.untilTick) {
        const rand = Math.random();
        const dirX = rand < 0.38 ? -1 : rand < 0.76 ? 1 : 0;
        const nearLadder = SHIP_MAP.ladders.some((l) => Math.abs(l.x - player.x) < 28);
        const dirY = nearLadder && Math.random() < 0.5 ? (Math.random() < 0.5 ? -1 : 1) : 0;
        botState = {
          dirX,
          dirY,
          untilTick: managed.tick + 20 + Math.floor(Math.random() * 40),
        };
        managed.botTimers.set(player.id, botState);
      }
      moveX = botState.dirX;
      moveY = botState.dirY;
    } else if (player.connected) {
      const input = managed.inputs.get(player.id);
      if (input) {
        moveX = input.moveX;
        moveY = input.moveY;
        player.lastInputSeq = input.seq;
      }
    }

    const next = stepPlayerPhysics(
      {
        x: player.x,
        y: player.y,
        vx: player.vx,
        vy: player.vy,
        facing: player.facing,
        deck: player.deck,
        onLadder: player.onLadder,
        nearTaskId: player.nearTaskId,
      },
      { moveX, moveY },
      dt,
      managed.state.floodLevel,
      SHIP_MAP,
      speedMultiplier
    );

    player.x = next.x;
    player.y = next.y;
    player.vx = next.vx;
    player.vy = next.vy;
    player.facing = next.facing;
    player.deck = next.deck;
    player.onLadder = next.onLadder;
    player.nearTaskId = next.nearTaskId;
    const nearVent = SHIP_MAP.vents.find(
      (v) => v.deck === player.deck && Math.abs(v.x - player.x) <= 68
    );
    player.nearVentId = nearVent ? nearVent.id : null;
  }

  managed.state.serverTime = now;

  return {
    phaseChanged,
    sabotageCompletedTaskId,
    sabotageCancelled,
    bossNotice,
    timeouts,
    snapshot: {
      tick: managed.tick,
      serverTime: now,
      phase: managed.state.phase,
      integrity: managed.state.integrity,
      timeLeftSec: Math.ceil(managed.state.timeLeftSec),
      completedTasks: managed.state.completedTasks,
      totalCrewTasks: managed.state.totalCrewTasks,
      targetTasks: managed.state.targetTasks,
      floodLevel: managed.state.floodLevel,
      sabotagedTaskIds: [...managed.state.sabotagedTaskIds],
      speedBoostActive,
      blackoutActive,
      boss: managed.state.boss
        ? {
            ...managed.state.boss,
            tentacles: managed.state.boss.tentacles.map((t) => ({
              ...t,
              pinnedBy: [...t.pinnedBy],
            })),
          }
        : null,
      players: managed.state.players.map((p) => ({
        id: p.id,
        x: p.x,
        y: p.y,
        vx: p.vx,
        vy: p.vy,
        facing: p.facing,
        deck: p.deck,
        onLadder: p.onLadder,
        nearTaskId: p.nearTaskId,
        nearVentId: p.nearVentId,
        workingTaskId: p.workingTaskId,
        isSpectator: p.isSpectator,
        connected: p.connected,
        lastInputSeq: p.lastInputSeq,
      })),
    },
  };
}

export function startGameLoop(
  roomManager: RoomManager,
  callbacks: GameLoopCallbacks
): NodeJS.Timeout {
  const dt = SERVER_TICK_MS / 1000;
  return setInterval(() => {
    const now = Date.now();
    for (const managed of roomManager.getAllRooms()) {
      // Advance ROLE_REVEAL -> PLAYING after 3 seconds
      if (
        managed.state.phase === GamePhase.ROLE_REVEAL &&
        managed.state.roleRevealEndsAt !== null &&
        now >= managed.state.roleRevealEndsAt
      ) {
        managed.state.phase = transitionPhase(managed.state.phase, GamePhase.PLAYING);
        managed.state.roleRevealEndsAt = null;
        managed.state.serverTime = now;
        callbacks.onRoomStateChanged(managed.state.code);
      }

      // Advance MEETING stages automatically (45s discussion -> 20s voting -> 4s result)
      if (managed.state.phase === GamePhase.MEETING) {
        if (roomManager.advanceMeetingStage(managed, now)) {
          callbacks.onRoomStateChanged(managed.state.code);
        }
        continue;
      }

      // Advance BOSS_INTRO (4s) -> BOSS_FIGHT
      if (
        managed.state.phase === GamePhase.BOSS_INTRO &&
        managed.state.boss?.introEndsAt &&
        now >= managed.state.boss.introEndsAt
      ) {
        managed.state.phase = transitionPhase(managed.state.phase, GamePhase.BOSS_FIGHT);
        managed.state.boss.introEndsAt = null;
        managed.state.serverTime = now;
        callbacks.onRoomStateChanged(managed.state.code);
      }

      if (!isPlayablePhase(managed.state.phase)) continue;

      const {
        snapshot,
        phaseChanged,
        sabotageCompletedTaskId,
        sabotageCancelled,
        bossNotice,
        timeouts,
      } = stepRoomSimulation(managed, dt, now);

      if (bossNotice) {
        callbacks.onRoomNotice?.(managed.state.code, { type: 'warn', message: bossNotice });
      }

      if ((sabotageCompletedTaskId !== null || sabotageCancelled) && managed.saboteurId) {
        callbacks.onPrivateUpdate?.(managed.state.code, managed.saboteurId);
      }

      if (sabotageCompletedTaskId !== null) {
        callbacks.onRoomStateChanged(managed.state.code);
        // Subtle proximity hint to nearby Crew on same deck (without revealing Saboteur's name)
        const spot = SHIP_MAP.task_spots.find((s) => s.id === sabotageCompletedTaskId);
        if (spot) {
          for (const p of managed.state.players) {
            if (p.id === managed.saboteurId || p.isBot || p.isSpectator) continue;
            if (p.deck === spot.deck && Math.hypot(p.x - spot.x, p.y - spot.y) <= 320) {
              const sockId = managed.playerIdToSocket.get(p.id);
              if (sockId) {
                callbacks.onPlayerNotice?.(sockId, {
                  type: 'warn',
                  message: '⚠️ تسمع صوت تخريب قريب في هذا الطابق!',
                });
              }
            }
          }
        }
      }

      for (const to of timeouts) {
        const sockId = managed.playerIdToSocket.get(to.playerId);
        if (sockId) {
          callbacks.onTaskTimeout(
            sockId,
            { taskId: to.taskId, status: 'failed', reason: 'timeout', isFake: to.isFake },
            to.playerId,
            managed.state.code
          );
        }
      }

      if (phaseChanged) {
        callbacks.onRoomStateChanged(managed.state.code);
      }
      callbacks.onSnapshot(managed.state.code, snapshot);
    }
  }, SERVER_TICK_MS);
}
