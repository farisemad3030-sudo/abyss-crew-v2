import {
  BLACKOUT_COOLDOWN_MS,
  BLACKOUT_DURATION_MS,
  computeFloodLevel,
  GamePhase,
  getEffectiveTask,
  getTaskDefinition,
  INNOCENT_EJECT_PENALTY,
  LEAK_COOLDOWN_MS,
  LEAK_INTEGRITY_DAMAGE,
  MAX_ACTIVE_SABOTAGES,
  MAX_PLAYERS,
  MEETING_DISCUSSION_SEC,
  MEETING_VOTING_SEC,
  MIN_PLAYERS,
  PLAYER_COLORS,
  ROLE_REVEAL_MS,
  ROUND_DURATION_SEC,
  SABOTAGE_CHANNEL_MS,
  SHIP_MAP,
  transitionPhase,
  VENT_COOLDOWN_MS,
  type AckResult,
  type AssignedTask,
  type InputState,
  type JoinSuccessData,
  type PlayerRole,
  type PlayerState,
  type PrivatePlayerData,
  type RoomState,
  type SaboteurCooldowns,
  type TaskCompleteSuccessData,
  type TaskStartSuccessData,
} from '@abyss/shared';
import {
  applyIntegrityChange,
  assignRolesAndTasks,
  evaluatePhase1Outcome,
} from './taskEngine.js';
import { applySpecialTaskEffect, type SpecialTaskEffectResult } from './specialTasks.js';
import { tallyVotes } from './meetingEngine.js';
import { handleBossAction, initBossFight } from './bossEngine.js';

const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ';
const BOT_NAMES = ['بحّار ١', 'بحّار ٢', 'بحّار ٣', 'بحّار ٤', 'بحّار ٥'];

export interface ManagedRoom {
  state: RoomState;
  socketToPlayerId: Map<string, string>;
  playerIdToSocket: Map<string, string>;
  inputs: Map<string, InputState>;
  roles: Map<string, PlayerRole>;
  tasks: Map<string, AssignedTask[]>;
  saboteurId: string | null;
  saboteurCooldowns: SaboteurCooldowns;
  saboteurActions: string[];
  meetingVotes: Map<string, string | 'skip'>;
  tick: number;
  botTimers: Map<string, { dirX: number; dirY: number; untilTick: number }>;
}

function emptyCooldowns(): SaboteurCooldowns {
  return {
    sabotageEndsAt: 0,
    leakEndsAt: 0,
    blackoutEndsAt: 0,
    ventEndsAt: 0,
    channelTaskId: null,
    channelEndsAt: null,
  };
}

function sanitizeName(raw: string): string {
  return raw.trim().replace(/\s+/g, ' ').slice(0, 18);
}

function generateRoomCode(existing: Set<string>): string {
  for (let attempt = 0; attempt < 200; attempt++) {
    let code = '';
    for (let i = 0; i < 4; i++) {
      code += CODE_ALPHABET[Math.floor(Math.random() * CODE_ALPHABET.length)];
    }
    if (!existing.has(code)) return code;
  }
  throw new Error('Could not allocate unique room code');
}

function pickAvailableColor(room: RoomState, preferred: string): string {
  const used = new Set(room.players.map((p) => p.color));
  if (preferred && !used.has(preferred)) return preferred;
  const free = PLAYER_COLORS.find((c) => !used.has(c.hex));
  return free ? free.hex : preferred || PLAYER_COLORS[0].hex;
}

export class RoomManager {
  private rooms = new Map<string, ManagedRoom>();
  private socketToRoom = new Map<string, string>();
  private cleanupTimers = new Map<string, NodeJS.Timeout>();
  private playerCounter = 0;
  private emptyRoomGraceMs: number;

  constructor(emptyRoomGraceMs = 30_000) {
    this.emptyRoomGraceMs = emptyRoomGraceMs;
  }

  private cancelCleanup(code: string): void {
    const timer = this.cleanupTimers.get(code);
    if (timer) {
      clearTimeout(timer);
      this.cleanupTimers.delete(code);
    }
  }

  private nextPlayerId(prefix = 'p'): string {
    this.playerCounter += 1;
    return `${prefix}_${this.playerCounter}_${Math.random().toString(36).slice(2, 6)}`;
  }

  getRoom(code: string): ManagedRoom | undefined {
    return this.rooms.get(code.toUpperCase());
  }

  getRoomBySocket(socketId: string): ManagedRoom | undefined {
    const code = this.socketToRoom.get(socketId);
    return code ? this.rooms.get(code) : undefined;
  }

  getAllRooms(): ManagedRoom[] {
    return Array.from(this.rooms.values());
  }

  getPrivateData(code: string, playerId: string): PrivatePlayerData | null {
    const managed = this.rooms.get(code);
    if (!managed) return null;
    const role = managed.roles.get(playerId);
    const tasks = managed.tasks.get(playerId);
    if (!role || !tasks) return null;
    return {
      role,
      tasks: tasks.map((t) => ({ ...t })),
      saboteurCooldowns:
        role === 'saboteur' ? { ...managed.saboteurCooldowns } : undefined,
    };
  }

  createRoom(
    socketId: string,
    rawName: string,
    color: string,
    devMode = false
  ): AckResult<JoinSuccessData> {
    const name = sanitizeName(rawName);
    if (name.length < 2) {
      return { ok: false, error: 'INVALID_NAME' };
    }

    this.leaveRoom(socketId);

    const code = generateRoomCode(new Set(this.rooms.keys()));
    const playerId = this.nextPlayerId();
    const spawn = SHIP_MAP.spawns[0]!;

    const host: PlayerState = {
      id: playerId,
      name,
      color: color || PLAYER_COLORS[0].hex,
      isHost: true,
      isBot: false,
      connected: true,
      x: spawn.x,
      y: spawn.y,
      vx: 0,
      vy: 0,
      facing: 'right',
      deck: spawn.deck,
      onLadder: false,
      nearTaskId: null,
      nearVentId: null,
      workingTaskId: null,
      isSpectator: false,
      usedEmergencyBell: false,
      lastInputSeq: 0,
    };

    const roomState: RoomState = {
      code,
      phase: GamePhase.LOBBY,
      hostId: playerId,
      devMode,
      players: [host],
      integrity: 100,
      timeLeftSec: ROUND_DURATION_SEC,
      completedTasks: 0,
      totalCrewTasks: 0,
      targetTasks: 0,
      floodLevel: computeFloodLevel(100),
      sabotagedTaskIds: [],
      speedBoostEndsAt: null,
      blackoutEndsAt: null,
      meeting: null,
      boss: null,
      roleRevealEndsAt: null,
      gameOver: null,
      serverTime: Date.now(),
    };

    const managed: ManagedRoom = {
      state: roomState,
      socketToPlayerId: new Map([[socketId, playerId]]),
      playerIdToSocket: new Map([[playerId, socketId]]),
      inputs: new Map(),
      roles: new Map(),
      tasks: new Map(),
      saboteurId: null,
      saboteurCooldowns: emptyCooldowns(),
      saboteurActions: [],
      meetingVotes: new Map(),
      tick: 0,
      botTimers: new Map(),
    };

    this.rooms.set(code, managed);
    this.socketToRoom.set(socketId, code);

    return {
      ok: true,
      data: { playerId, room: this.cloneRoomState(roomState), reconnected: false },
    };
  }

  joinRoom(
    socketId: string,
    rawCode: string,
    rawName: string,
    color: string
  ): AckResult<JoinSuccessData> {
    const code = rawCode.trim().toUpperCase();
    const name = sanitizeName(rawName);
    if (name.length < 2) {
      return { ok: false, error: 'INVALID_NAME' };
    }

    const managed = this.rooms.get(code);
    if (!managed) {
      return { ok: false, error: 'ROOM_NOT_FOUND' };
    }

    const existingByName = managed.state.players.find(
      (p) => !p.isBot && p.name.toLowerCase() === name.toLowerCase()
    );
    if (existingByName) {
      if (existingByName.connected) {
        return { ok: false, error: 'NAME_TAKEN' };
      }
      if (this.socketToRoom.get(socketId) !== code) {
        this.leaveRoom(socketId);
      }
      existingByName.connected = true;
      this.cancelCleanup(code);
      managed.socketToPlayerId.set(socketId, existingByName.id);
      managed.playerIdToSocket.set(existingByName.id, socketId);
      this.socketToRoom.set(socketId, code);
      managed.state.serverTime = Date.now();
      return {
        ok: true,
        data: {
          playerId: existingByName.id,
          room: this.cloneRoomState(managed.state),
          reconnected: true,
        },
      };
    }

    if (managed.state.phase !== GamePhase.LOBBY) {
      return { ok: false, error: 'GAME_IN_PROGRESS' };
    }

    if (managed.state.players.length >= MAX_PLAYERS) {
      return { ok: false, error: 'ROOM_FULL' };
    }

    this.leaveRoom(socketId);

    const playerId = this.nextPlayerId();
    const spawn = SHIP_MAP.spawns[managed.state.players.length % SHIP_MAP.spawns.length]!;
    const player: PlayerState = {
      id: playerId,
      name,
      color: pickAvailableColor(managed.state, color),
      isHost: false,
      isBot: false,
      connected: true,
      x: spawn.x,
      y: spawn.y,
      vx: 0,
      vy: 0,
      facing: 'right',
      deck: spawn.deck,
      onLadder: false,
      nearTaskId: null,
      nearVentId: null,
      workingTaskId: null,
      isSpectator: false,
      usedEmergencyBell: false,
      lastInputSeq: 0,
    };

    managed.state.players.push(player);
    managed.socketToPlayerId.set(socketId, playerId);
    managed.playerIdToSocket.set(playerId, socketId);
    this.socketToRoom.set(socketId, code);
    managed.state.serverTime = Date.now();

    return {
      ok: true,
      data: {
        playerId,
        room: this.cloneRoomState(managed.state),
        reconnected: false,
      },
    };
  }

  devAddBot(socketId: string): AckResult {
    const managed = this.getRoomBySocket(socketId);
    if (!managed) return { ok: false, error: 'ROOM_NOT_FOUND' };
    const playerId = managed.socketToPlayerId.get(socketId);
    if (playerId !== managed.state.hostId) return { ok: false, error: 'NOT_HOST' };
    if (managed.state.phase !== GamePhase.LOBBY) return { ok: false, error: 'INVALID_PHASE' };
    if (managed.state.players.length >= MAX_PLAYERS) return { ok: false, error: 'ROOM_FULL' };

    const botIndex = managed.state.players.filter((p) => p.isBot).length;
    const botId = this.nextPlayerId('bot');
    const spawn = SHIP_MAP.spawns[managed.state.players.length % SHIP_MAP.spawns.length]!;
    const bot: PlayerState = {
      id: botId,
      name: BOT_NAMES[botIndex] ?? `بوت ${botIndex + 1}`,
      color: pickAvailableColor(managed.state, ''),
      isHost: false,
      isBot: true,
      connected: true,
      x: spawn.x,
      y: spawn.y,
      vx: 0,
      vy: 0,
      facing: 'right',
      deck: spawn.deck,
      onLadder: false,
      nearTaskId: null,
      nearVentId: null,
      workingTaskId: null,
      isSpectator: false,
      usedEmergencyBell: false,
      lastInputSeq: 0,
    };

    managed.state.players.push(bot);
    managed.state.serverTime = Date.now();
    return { ok: true };
  }

  devRemoveBot(socketId: string): AckResult {
    const managed = this.getRoomBySocket(socketId);
    if (!managed) return { ok: false, error: 'ROOM_NOT_FOUND' };
    const playerId = managed.socketToPlayerId.get(socketId);
    if (playerId !== managed.state.hostId) return { ok: false, error: 'NOT_HOST' };
    if (managed.state.phase !== GamePhase.LOBBY) return { ok: false, error: 'INVALID_PHASE' };

    for (let i = managed.state.players.length - 1; i >= 0; i--) {
      if (managed.state.players[i]?.isBot) {
        const [removed] = managed.state.players.splice(i, 1);
        if (removed) managed.botTimers.delete(removed.id);
        managed.state.serverTime = Date.now();
        return { ok: true };
      }
    }
    return { ok: true };
  }

  startGame(socketId: string, allowSolo = false): AckResult {
    const managed = this.getRoomBySocket(socketId);
    if (!managed) return { ok: false, error: 'ROOM_NOT_FOUND' };

    const playerId = managed.socketToPlayerId.get(socketId);
    if (playerId !== managed.state.hostId) return { ok: false, error: 'NOT_HOST' };
    if (managed.state.phase !== GamePhase.LOBBY) return { ok: false, error: 'INVALID_PHASE' };

    const minRequired = managed.state.devMode && allowSolo ? 1 : MIN_PLAYERS;
    if (managed.state.players.length < minRequired) {
      return { ok: false, error: 'NOT_ENOUGH_PLAYERS' };
    }
    if (managed.state.players.length > MAX_PLAYERS) {
      return { ok: false, error: 'ROOM_FULL' };
    }

    const now = Date.now();
    const assignment = assignRolesAndTasks(managed.state.players);
    managed.saboteurId = assignment.saboteurId;
    managed.roles = assignment.roles;
    managed.tasks = assignment.tasks;

    managed.state.phase = transitionPhase(managed.state.phase, GamePhase.ROLE_REVEAL);
    managed.state.roleRevealEndsAt = now + ROLE_REVEAL_MS;
    managed.state.integrity = 100;
    managed.state.floodLevel = computeFloodLevel(100);
    managed.state.timeLeftSec = ROUND_DURATION_SEC;
    managed.state.completedTasks = 0;
    managed.state.totalCrewTasks = assignment.totalCrewTasks;
    managed.state.targetTasks = assignment.targetTasks;
    managed.state.sabotagedTaskIds = [];
    managed.state.speedBoostEndsAt = null;
    managed.state.blackoutEndsAt = null;
    managed.state.meeting = null;
    managed.state.boss = null;
    managed.state.gameOver = null;
    managed.saboteurCooldowns = emptyCooldowns();
    managed.saboteurActions = [];
    managed.meetingVotes.clear();

    managed.state.players.forEach((p, idx) => {
      const spawn = SHIP_MAP.spawns[idx % SHIP_MAP.spawns.length]!;
      p.x = spawn.x;
      p.y = spawn.y;
      p.vx = 0;
      p.vy = 0;
      p.deck = spawn.deck;
      p.onLadder = false;
      p.workingTaskId = null;
      p.isSpectator = false;
      p.usedEmergencyBell = false;
    });
    managed.state.serverTime = now;
    return { ok: true };
  }

  returnToLobby(socketId: string): AckResult {
    const managed = this.getRoomBySocket(socketId);
    if (!managed) return { ok: false, error: 'ROOM_NOT_FOUND' };
    const playerId = managed.socketToPlayerId.get(socketId);
    if (playerId !== managed.state.hostId) return { ok: false, error: 'NOT_HOST' };
    if (
      managed.state.phase !== GamePhase.GAME_OVER &&
      managed.state.phase !== GamePhase.BOSS_INTRO
    ) {
      return { ok: false, error: 'INVALID_PHASE' };
    }

    managed.state.phase = transitionPhase(managed.state.phase, GamePhase.LOBBY);
    managed.state.integrity = 100;
    managed.state.floodLevel = computeFloodLevel(100);
    managed.state.timeLeftSec = ROUND_DURATION_SEC;
    managed.state.completedTasks = 0;
    managed.state.totalCrewTasks = 0;
    managed.state.targetTasks = 0;
    managed.state.sabotagedTaskIds = [];
    managed.state.speedBoostEndsAt = null;
    managed.state.blackoutEndsAt = null;
    managed.state.meeting = null;
    managed.state.boss = null;
    managed.state.roleRevealEndsAt = null;
    managed.state.gameOver = null;
    managed.roles.clear();
    managed.tasks.clear();
    managed.saboteurId = null;
    managed.saboteurCooldowns = emptyCooldowns();
    managed.saboteurActions = [];
    managed.meetingVotes.clear();
    managed.state.players.forEach((p) => {
      p.workingTaskId = null;
      p.isSpectator = false;
      p.usedEmergencyBell = false;
    });
    managed.state.serverTime = Date.now();
    return { ok: true };
  }

  startTask(socketId: string, taskId: number): AckResult<TaskStartSuccessData> {
    const managed = this.getRoomBySocket(socketId);
    if (!managed) return { ok: false, error: 'ROOM_NOT_FOUND' };
    if (managed.state.phase !== GamePhase.PLAYING) {
      return { ok: false, error: 'INVALID_PHASE' };
    }
    const playerId = managed.socketToPlayerId.get(socketId);
    if (!playerId) return { ok: false, error: 'ROOM_NOT_FOUND' };

    const player = managed.state.players.find((p) => p.id === playerId);
    const playerTasks = managed.tasks.get(playerId);
    if (!player || !playerTasks) return { ok: false, error: 'TASK_NOT_ASSIGNED' };
    if (player.isSpectator) return { ok: false, error: 'SPECTATOR_FORBIDDEN' };

    const isSabotaged = managed.state.sabotagedTaskIds.includes(taskId);
    const isCrew = managed.roles.get(playerId) === 'crew';
    let assigned = playerTasks.find((t) => t.taskId === taskId);

    if (!assigned && isSabotaged && isCrew) {
      assigned = {
        taskId,
        status: 'pending',
        isFake: false,
        startedAt: null,
        deadlineAt: null,
      };
      playerTasks.push(assigned);
    }

    if (!assigned) return { ok: false, error: 'TASK_NOT_ASSIGNED' };
    if (assigned.status === 'completed' && !isSabotaged) {
      return { ok: false, error: 'TASK_ALREADY_DONE' };
    }

    const spot = SHIP_MAP.task_spots.find((s) => s.id === taskId);
    const rawDef = getTaskDefinition(taskId);
    if (!spot || !rawDef) return { ok: false, error: 'TASK_NOT_ASSIGNED' };
    const def = getEffectiveTask(rawDef, isSabotaged);

    const dist = Math.hypot(spot.x - player.x, spot.y - player.y);
    if (player.deck !== spot.deck || dist > spot.interactRadius + 28) {
      return { ok: false, error: 'TASK_TOO_FAR' };
    }

    // Cancel any other active task for this player
    for (const t of playerTasks) {
      if (t.status === 'active') {
        t.status = 'pending';
        t.startedAt = null;
        t.deadlineAt = null;
      }
    }

    const now = Date.now();
    assigned.status = 'active';
    assigned.startedAt = now;
    assigned.deadlineAt = now + def.duration * 1000;
    player.workingTaskId = taskId;
    managed.inputs.set(playerId, { moveX: 0, moveY: 0, interact: false, seq: player.lastInputSeq });

    return {
      ok: true,
      data: { task: { ...assigned }, definition: def },
    };
  }

  completeTask(
    socketId: string,
    taskId: number,
    success: boolean
  ): AckResult<TaskCompleteSuccessData> & {
    phaseChanged?: boolean;
    isFake?: boolean;
    special?: SpecialTaskEffectResult;
  } {
    const managed = this.getRoomBySocket(socketId);
    if (!managed) return { ok: false, error: 'ROOM_NOT_FOUND' };
    if (managed.state.phase !== GamePhase.PLAYING) {
      return { ok: false, error: 'INVALID_PHASE' };
    }
    const playerId = managed.socketToPlayerId.get(socketId);
    if (!playerId) return { ok: false, error: 'ROOM_NOT_FOUND' };

    const player = managed.state.players.find((p) => p.id === playerId);
    const playerTasks = managed.tasks.get(playerId);
    const assigned = playerTasks?.find((t) => t.taskId === taskId);
    const rawDef = getTaskDefinition(taskId);

    if (!player || !assigned || !rawDef) return { ok: false, error: 'TASK_NOT_ASSIGNED' };
    if (assigned.status !== 'active') return { ok: false, error: 'TASK_NOT_ACTIVE' };

    const isSabotaged = managed.state.sabotagedTaskIds.includes(taskId);
    const def = getEffectiveTask(rawDef, isSabotaged);

    const now = Date.now();
    const withinTime = assigned.deadlineAt !== null && now <= assigned.deadlineAt + 1500;
    const effectiveSuccess = success && withinTime;

    player.workingTaskId = null;
    assigned.startedAt = null;
    assigned.deadlineAt = null;

    if (assigned.isFake) {
      assigned.status = effectiveSuccess ? 'completed' : 'pending';
      return {
        ok: true,
        isFake: true,
        data: {
          integrity: managed.state.integrity,
          completedTasks: managed.state.completedTasks,
          totalCrewTasks: managed.state.totalCrewTasks,
        },
      };
    }

    let special: SpecialTaskEffectResult | undefined;
    if (effectiveSuccess) {
      assigned.status = 'completed';
      managed.state.completedTasks += 1;
      if (isSabotaged) {
        managed.state.sabotagedTaskIds = managed.state.sabotagedTaskIds.filter((id) => id !== taskId);
      }
      const updated = applyIntegrityChange(managed.state.integrity, def.reward);
      managed.state.integrity = updated.integrity;
      managed.state.floodLevel = updated.floodLevel;
      special = applySpecialTaskEffect(taskId, managed.state, now);
    } else {
      assigned.status = 'pending';
      const updated = applyIntegrityChange(managed.state.integrity, -def.penalty);
      managed.state.integrity = updated.integrity;
      managed.state.floodLevel = updated.floodLevel;
    }

    let phaseChanged = false;
    const outcome = evaluatePhase1Outcome(managed.state, managed.saboteurId);
    if (outcome) {
      outcome.saboteurActions = [...managed.saboteurActions];
      managed.state.phase = transitionPhase(managed.state.phase, GamePhase.GAME_OVER);
      managed.state.gameOver = outcome;
      phaseChanged = true;
    }

    managed.state.serverTime = now;
    return {
      ok: true,
      phaseChanged,
      isFake: false,
      special,
      data: {
        integrity: managed.state.integrity,
        completedTasks: managed.state.completedTasks,
        totalCrewTasks: managed.state.totalCrewTasks,
      },
    };
  }

  cancelTask(socketId: string, taskId: number): boolean {
    const managed = this.getRoomBySocket(socketId);
    if (!managed) return false;
    const playerId = managed.socketToPlayerId.get(socketId);
    if (!playerId) return false;
    const player = managed.state.players.find((p) => p.id === playerId);
    const assigned = managed.tasks.get(playerId)?.find((t) => t.taskId === taskId);
    if (!player || !assigned || assigned.status !== 'active') return false;

    assigned.status = 'pending';
    assigned.startedAt = null;
    assigned.deadlineAt = null;
    if (player.workingTaskId === taskId) {
      player.workingTaskId = null;
    }
    return true;
  }

  startSabotage(socketId: string, taskId: number, now = Date.now()): AckResult {
    const managed = this.getRoomBySocket(socketId);
    if (!managed) return { ok: false, error: 'ROOM_NOT_FOUND' };
    if (managed.state.phase !== GamePhase.PLAYING) return { ok: false, error: 'INVALID_PHASE' };

    const playerId = managed.socketToPlayerId.get(socketId);
    if (!playerId || managed.roles.get(playerId) !== 'saboteur') {
      return { ok: false, error: 'NOT_SABOTEUR' };
    }
    const player = managed.state.players.find((p) => p.id === playerId);
    if (!player || player.isSpectator) return { ok: false, error: 'SPECTATOR_FORBIDDEN' };

    if (now < managed.saboteurCooldowns.sabotageEndsAt) {
      return { ok: false, error: 'ON_COOLDOWN' };
    }
    if (managed.state.sabotagedTaskIds.includes(taskId)) {
      return { ok: false, error: 'ALREADY_SABOTAGED' };
    }
    if (managed.state.sabotagedTaskIds.length >= MAX_ACTIVE_SABOTAGES) {
      return { ok: false, error: 'INVALID_PHASE' };
    }

    const spot = SHIP_MAP.task_spots.find((s) => s.id === taskId);
    if (!spot || player.deck !== spot.deck || Math.hypot(spot.x - player.x, spot.y - player.y) > spot.interactRadius + 28) {
      return { ok: false, error: 'TASK_TOO_FAR' };
    }

    managed.saboteurCooldowns.channelTaskId = taskId;
    managed.saboteurCooldowns.channelEndsAt = now + SABOTAGE_CHANNEL_MS;
    player.workingTaskId = taskId;
    return { ok: true };
  }

  triggerLeak(socketId: string, now = Date.now()): AckResult & { phaseChanged?: boolean } {
    const managed = this.getRoomBySocket(socketId);
    if (!managed) return { ok: false, error: 'ROOM_NOT_FOUND' };
    if (managed.state.phase !== GamePhase.PLAYING) return { ok: false, error: 'INVALID_PHASE' };
    const playerId = managed.socketToPlayerId.get(socketId);
    if (!playerId || managed.roles.get(playerId) !== 'saboteur') {
      return { ok: false, error: 'NOT_SABOTEUR' };
    }
    const player = managed.state.players.find((p) => p.id === playerId);
    if (!player || player.isSpectator) return { ok: false, error: 'SPECTATOR_FORBIDDEN' };
    if (now < managed.saboteurCooldowns.leakEndsAt) return { ok: false, error: 'ON_COOLDOWN' };

    managed.saboteurCooldowns.leakEndsAt = now + LEAK_COOLDOWN_MS;
    managed.saboteurActions.push('🌊 فتح تسريب مياه (−12% سلامة)');
    const updated = applyIntegrityChange(managed.state.integrity, -LEAK_INTEGRITY_DAMAGE);
    managed.state.integrity = updated.integrity;
    managed.state.floodLevel = updated.floodLevel;

    let phaseChanged = false;
    const outcome = evaluatePhase1Outcome(managed.state, managed.saboteurId);
    if (outcome) {
      outcome.saboteurActions = [...managed.saboteurActions];
      managed.state.phase = transitionPhase(managed.state.phase, GamePhase.GAME_OVER);
      managed.state.gameOver = outcome;
      phaseChanged = true;
    }
    managed.state.serverTime = now;
    return { ok: true, phaseChanged };
  }

  triggerBlackout(socketId: string, now = Date.now()): AckResult {
    const managed = this.getRoomBySocket(socketId);
    if (!managed) return { ok: false, error: 'ROOM_NOT_FOUND' };
    if (managed.state.phase !== GamePhase.PLAYING) return { ok: false, error: 'INVALID_PHASE' };
    const playerId = managed.socketToPlayerId.get(socketId);
    if (!playerId || managed.roles.get(playerId) !== 'saboteur') {
      return { ok: false, error: 'NOT_SABOTEUR' };
    }
    const player = managed.state.players.find((p) => p.id === playerId);
    if (!player || player.isSpectator) return { ok: false, error: 'SPECTATOR_FORBIDDEN' };
    if (now < managed.saboteurCooldowns.blackoutEndsAt) return { ok: false, error: 'ON_COOLDOWN' };

    managed.saboteurCooldowns.blackoutEndsAt = now + BLACKOUT_COOLDOWN_MS;
    managed.saboteurActions.push('💡 قطع الإضاءة 15 ثانية');
    managed.state.blackoutEndsAt = now + BLACKOUT_DURATION_MS;
    managed.state.serverTime = now;
    return { ok: true };
  }

  useVent(socketId: string, now = Date.now()): AckResult {
    const managed = this.getRoomBySocket(socketId);
    if (!managed) return { ok: false, error: 'ROOM_NOT_FOUND' };
    if (managed.state.phase !== GamePhase.PLAYING) return { ok: false, error: 'INVALID_PHASE' };
    const playerId = managed.socketToPlayerId.get(socketId);
    if (!playerId || managed.roles.get(playerId) !== 'saboteur') {
      return { ok: false, error: 'NOT_SABOTEUR' };
    }
    const player = managed.state.players.find((p) => p.id === playerId);
    if (!player || player.isSpectator) return { ok: false, error: 'SPECTATOR_FORBIDDEN' };
    if (now < managed.saboteurCooldowns.ventEndsAt) return { ok: false, error: 'ON_COOLDOWN' };

    const nearVent = SHIP_MAP.vents.find(
      (v) => v.deck === player.deck && Math.abs(v.x - player.x) <= 68
    );
    if (!nearVent) return { ok: false, error: 'TASK_TOO_FAR' };
    const targetVent = SHIP_MAP.vents.find((v) => v.id === nearVent.targetVentId);
    if (!targetVent) return { ok: false, error: 'TASK_TOO_FAR' };

    managed.saboteurCooldowns.ventEndsAt = now + VENT_COOLDOWN_MS;
    managed.saboteurActions.push('🕳️ استخدم الممر السري للتنقل بين الطوابق');
    player.x = targetVent.x;
    player.y = SHIP_MAP.deckFloors[targetVent.deck];
    player.deck = targetVent.deck;
    player.vx = 0;
    player.vy = 0;
    player.onLadder = false;
    managed.state.serverTime = now;
    return { ok: true };
  }

  callMeeting(socketId: string, now = Date.now()): AckResult {
    const managed = this.getRoomBySocket(socketId);
    if (!managed) return { ok: false, error: 'ROOM_NOT_FOUND' };
    if (managed.state.phase !== GamePhase.PLAYING) return { ok: false, error: 'INVALID_PHASE' };

    const playerId = managed.socketToPlayerId.get(socketId);
    const caller = managed.state.players.find((p) => p.id === playerId);
    if (!caller) return { ok: false, error: 'ROOM_NOT_FOUND' };
    if (caller.isSpectator) return { ok: false, error: 'SPECTATOR_FORBIDDEN' };
    if (caller.usedEmergencyBell) return { ok: false, error: 'BELL_ALREADY_USED' };

    caller.usedEmergencyBell = true;
    managed.saboteurCooldowns.channelTaskId = null;
    managed.saboteurCooldowns.channelEndsAt = null;
    managed.meetingVotes.clear();

    for (const p of managed.state.players) {
      p.workingTaskId = null;
      const tasks = managed.tasks.get(p.id);
      if (tasks) {
        for (const t of tasks) {
          if (t.status === 'active') {
            t.status = 'pending';
            t.startedAt = null;
            t.deadlineAt = null;
          }
        }
      }
    }

    managed.state.phase = transitionPhase(managed.state.phase, GamePhase.MEETING);
    managed.state.meeting = {
      callerId: caller.id,
      callerName: caller.name,
      stage: 'discussion',
      stageEndsAt: now + MEETING_DISCUSSION_SEC * 1000,
      messages: [],
      votedPlayerIds: [],
      result: null,
    };
    managed.state.serverTime = now;
    return { ok: true };
  }

  sendMeetingChat(socketId: string, rawText: string, now = Date.now()): AckResult {
    const managed = this.getRoomBySocket(socketId);
    if (!managed || !managed.state.meeting) return { ok: false, error: 'INVALID_PHASE' };
    if (managed.state.phase !== GamePhase.MEETING) return { ok: false, error: 'INVALID_PHASE' };

    const playerId = managed.socketToPlayerId.get(socketId);
    const sender = managed.state.players.find((p) => p.id === playerId);
    if (!sender) return { ok: false, error: 'ROOM_NOT_FOUND' };
    if (sender.isSpectator) return { ok: false, error: 'SPECTATOR_FORBIDDEN' };

    const text = rawText.trim().slice(0, 160);
    if (!text) return { ok: false, error: 'INVALID_NAME' };

    managed.state.meeting.messages.push({
      id: `m_${now}_${Math.random().toString(36).slice(2, 6)}`,
      senderId: sender.id,
      senderName: sender.name,
      senderColor: sender.color,
      text,
      sentAt: now,
    });
    if (managed.state.meeting.messages.length > 60) {
      managed.state.meeting.messages.shift();
    }
    managed.state.serverTime = now;
    return { ok: true };
  }

  castMeetingVote(
    socketId: string,
    targetId: string | 'skip',
    now = Date.now()
  ): AckResult & { resolved?: boolean } {
    const managed = this.getRoomBySocket(socketId);
    if (!managed || !managed.state.meeting) return { ok: false, error: 'INVALID_PHASE' };
    if (managed.state.phase !== GamePhase.MEETING || managed.state.meeting.stage !== 'voting') {
      return { ok: false, error: 'INVALID_PHASE' };
    }

    const playerId = managed.socketToPlayerId.get(socketId);
    const voter = managed.state.players.find((p) => p.id === playerId);
    if (!voter) return { ok: false, error: 'ROOM_NOT_FOUND' };
    if (voter.isSpectator) return { ok: false, error: 'SPECTATOR_FORBIDDEN' };
    if (managed.meetingVotes.has(voter.id)) return { ok: false, error: 'ALREADY_VOTED' };

    if (targetId !== 'skip') {
      const target = managed.state.players.find((p) => p.id === targetId && !p.isSpectator);
      if (!target) return { ok: false, error: 'INVALID_PHASE' };
    }

    managed.meetingVotes.set(voter.id, targetId);
    managed.state.meeting.votedPlayerIds = Array.from(managed.meetingVotes.keys());

    const eligibleVoters = managed.state.players.filter(
      (p) => !p.isBot && !p.isSpectator && p.connected
    );
    const allVoted = eligibleVoters.every((p) => managed.meetingVotes.has(p.id));
    if (allVoted) {
      this.resolveMeetingVotes(managed, now);
      return { ok: true, resolved: true };
    }

    managed.state.serverTime = now;
    return { ok: true, resolved: false };
  }

  advanceMeetingStage(managed: ManagedRoom, now = Date.now()): boolean {
    const meeting = managed.state.meeting;
    if (!meeting || managed.state.phase !== GamePhase.MEETING) return false;
    if (now < meeting.stageEndsAt) return false;

    if (meeting.stage === 'discussion') {
      meeting.stage = 'voting';
      meeting.stageEndsAt = now + MEETING_VOTING_SEC * 1000;
      managed.state.serverTime = now;
      return true;
    }

    if (meeting.stage === 'voting') {
      this.resolveMeetingVotes(managed, now);
      return true;
    }

    if (meeting.stage === 'result') {
      const res = meeting.result;
      managed.state.meeting = null;
      managed.meetingVotes.clear();

      if (res?.ejectedPlayerId && res.wasSaboteur) {
        managed.state.phase = transitionPhase(managed.state.phase, GamePhase.BOSS_INTRO);
        managed.state.boss = initBossFight(managed.state, now);
      } else {
        const outcome = evaluatePhase1Outcome(managed.state, managed.saboteurId);
        if (outcome) {
          managed.state.phase = transitionPhase(managed.state.phase, GamePhase.GAME_OVER);
          managed.state.gameOver = outcome;
        } else {
          managed.state.phase = transitionPhase(managed.state.phase, GamePhase.PLAYING);
        }
      }
      managed.state.serverTime = now;
      return true;
    }

    return false;
  }

  devStartBoss(socketId: string, now = Date.now()): AckResult {
    const managed = this.getRoomBySocket(socketId);
    if (!managed) return { ok: false, error: 'ROOM_NOT_FOUND' };
    const playerId = managed.socketToPlayerId.get(socketId);
    if (playerId !== managed.state.hostId) return { ok: false, error: 'NOT_HOST' };
    if (!managed.state.devMode) return { ok: false, error: 'INVALID_PHASE' };

    managed.state.phase = GamePhase.BOSS_INTRO;
    managed.state.integrity = 100;
    managed.state.floodLevel = computeFloodLevel(100);
    managed.state.meeting = null;
    managed.state.gameOver = null;
    managed.state.boss = initBossFight(managed.state, now);
    managed.state.players.forEach((p, idx) => {
      const spawn = SHIP_MAP.spawns[idx % SHIP_MAP.spawns.length]!;
      p.x = spawn.x;
      p.y = spawn.y;
      p.deck = spawn.deck;
      p.vx = 0;
      p.vy = 0;
    });
    managed.state.serverTime = now;
    return { ok: true };
  }

  performBossAction(
    socketId: string,
    action:
      | 'pin_tentacle'
      | 'strike_tentacle'
      | 'repair_plank'
      | 'rescue_player'
      | 'charge_cannon'
      | 'fire_cannon',
    tentacleId?: number
  ): AckResult & { notice?: string } {
    const managed = this.getRoomBySocket(socketId);
    if (!managed) return { ok: false, error: 'ROOM_NOT_FOUND' };
    if (managed.state.phase !== GamePhase.BOSS_FIGHT) return { ok: false, error: 'INVALID_PHASE' };
    const playerId = managed.socketToPlayerId.get(socketId);
    const player = managed.state.players.find((p) => p.id === playerId);
    if (!player) return { ok: false, error: 'ROOM_NOT_FOUND' };

    const res = handleBossAction(managed.state, player, action, tentacleId);
    if (!res.ok) return { ok: false, error: 'INVALID_PHASE' };
    managed.state.serverTime = Date.now();
    return { ok: true, notice: res.notice };
  }

  resolveMeetingVotes(managed: ManagedRoom, now = Date.now()): void {
    const meeting = managed.state.meeting;
    if (!meeting) return;

    const result = tallyVotes(managed.meetingVotes, managed.state.players, managed.saboteurId);
    meeting.result = result;
    meeting.stage = 'result';
    meeting.stageEndsAt = now + 4000;

    if (result.ejectedPlayerId) {
      const ejected = managed.state.players.find((p) => p.id === result.ejectedPlayerId);
      if (ejected) {
        ejected.isSpectator = true;
      }
      if (!result.wasSaboteur) {
        const updated = applyIntegrityChange(managed.state.integrity, -INNOCENT_EJECT_PENALTY);
        managed.state.integrity = updated.integrity;
        managed.state.floodLevel = updated.floodLevel;
      }
    }
    managed.state.serverTime = now;
  }

  setPlayerInput(socketId: string, input: InputState): void {
    const managed = this.getRoomBySocket(socketId);
    if (!managed) return;
    const playerId = managed.socketToPlayerId.get(socketId);
    if (!playerId) return;
    managed.inputs.set(playerId, {
      moveX: Number.isFinite(input.moveX) ? Math.max(-1, Math.min(1, input.moveX)) : 0,
      moveY: Number.isFinite(input.moveY) ? Math.max(-1, Math.min(1, input.moveY)) : 0,
      interact: Boolean(input.interact),
      seq: Number.isFinite(input.seq) ? input.seq : 0,
    });
  }

  leaveRoom(socketId: string): { code: string; deleted: boolean } | null {
    const code = this.socketToRoom.get(socketId);
    if (!code) return null;
    this.socketToRoom.delete(socketId);

    const managed = this.rooms.get(code);
    if (!managed) return null;

    const playerId = managed.socketToPlayerId.get(socketId);
    managed.socketToPlayerId.delete(socketId);
    if (playerId && managed.playerIdToSocket.get(playerId) === socketId) {
      managed.playerIdToSocket.delete(playerId);
    }
    if (!playerId) return { code, deleted: false };

    if (managed.state.phase === GamePhase.LOBBY) {
      managed.state.players = managed.state.players.filter((p) => p.id !== playerId);
      managed.inputs.delete(playerId);

      const remainingHumans = managed.state.players.filter((p) => !p.isBot);
      if (remainingHumans.length === 0) {
        this.cancelCleanup(code);
        this.rooms.delete(code);
        return { code, deleted: true };
      }

      if (managed.state.hostId === playerId) {
        const nextHost = remainingHumans[0]!;
        nextHost.isHost = true;
        managed.state.hostId = nextHost.id;
      }
    } else {
      const player = managed.state.players.find((p) => p.id === playerId);
      if (player) {
        player.connected = false;
        if (player.workingTaskId !== null) {
          const active = managed.tasks.get(playerId)?.find((t) => t.taskId === player.workingTaskId);
          if (active && active.status === 'active') {
            active.status = 'pending';
            active.startedAt = null;
            active.deadlineAt = null;
          }
          player.workingTaskId = null;
        }
        managed.inputs.set(playerId, { moveX: 0, moveY: 0, interact: false, seq: player.lastInputSeq });
      }

      const anyConnectedHuman = managed.state.players.some((p) => !p.isBot && p.connected);
      if (!anyConnectedHuman) {
        this.cancelCleanup(code);
        if (this.emptyRoomGraceMs <= 0) {
          this.rooms.delete(code);
          return { code, deleted: true };
        }
        const timer = setTimeout(() => {
          const current = this.rooms.get(code);
          if (current && !current.state.players.some((p) => !p.isBot && p.connected)) {
            this.rooms.delete(code);
          }
          this.cleanupTimers.delete(code);
        }, this.emptyRoomGraceMs);
        timer.unref?.();
        this.cleanupTimers.set(code, timer);
      }
    }

    managed.state.serverTime = Date.now();
    return { code, deleted: false };
  }

  cloneRoomState(state: RoomState): RoomState {
    return {
      ...state,
      sabotagedTaskIds: [...state.sabotagedTaskIds],
      meeting: state.meeting
        ? {
            ...state.meeting,
            messages: state.meeting.messages.map((m) => ({ ...m })),
            votedPlayerIds: [...state.meeting.votedPlayerIds],
            result: state.meeting.result ? { ...state.meeting.result, tally: { ...state.meeting.result.tally } } : null,
          }
        : null,
      boss: state.boss
        ? {
            ...state.boss,
            tentacles: state.boss.tentacles.map((t) => ({ ...t, pinnedBy: [...t.pinnedBy] })),
          }
        : null,
      gameOver: state.gameOver ? { ...state.gameOver } : null,
      players: state.players.map((p) => ({ ...p })),
    };
  }
}
