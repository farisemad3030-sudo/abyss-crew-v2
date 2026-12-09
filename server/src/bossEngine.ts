import {
  BOSS_GRAB_DURATION_MS,
  BOSS_INTRO_MS,
  BOSS_LAST_STAND_SEC,
  type BossState,
  type GameOverSummary,
  type PlayerState,
  type RoomState,
} from '@abyss/shared';
import { applyIntegrityChange } from './taskEngine.js';

export function computePinsRequired(activePlayerCount: number): number {
  return activePlayerCount >= 4 ? 2 : 1;
}

/**
 * Starts Phase 2 (Octopus Boss): revives ALL players (including spectators & ejected Saboteur)
 * so the whole crew unites to survive.
 */
export function initBossFight(
  state: RoomState,
  now = Date.now()
): BossState {
  for (const p of state.players) {
    p.isSpectator = false;
    p.workingTaskId = null;
  }
  const activeCount = state.players.length;
  const pinsRequired = computePinsRequired(activeCount);

  return {
    stage: 'tentacles',
    introEndsAt: now + BOSS_INTRO_MS,
    headHp: 300,
    headMaxHp: 300,
    pinsRequired,
    tentacles: [
      {
        id: 0,
        role: 'deck_slam',
        nameAr: 'ذراع السطح',
        deck: 0,
        x: 680,
        hp: 100,
        maxHp: 100,
        severed: false,
        pinnedBy: [],
      },
      {
        id: 1,
        role: 'ship_tilt',
        nameAr: 'ذراع الميلان',
        deck: 1,
        x: 1840,
        hp: 100,
        maxHp: 100,
        severed: false,
        pinnedBy: [],
      },
      {
        id: 2,
        role: 'grabber',
        nameAr: 'ذراع الخطف',
        deck: 1,
        x: 560,
        hp: 100,
        maxHp: 100,
        severed: false,
        pinnedBy: [],
      },
    ],
    shipTilt: 0,
    tiltTarget: 0,
    brokenPlanks: 0,
    grabbedPlayerId: null,
    grabEndsAt: null,
    cannonCharge: 0,
    lastStandEndsAt: null,
    attackCooldownAt: now + BOSS_INTRO_MS + 3500,
  };
}

export function stepBossFight(
  state: RoomState,
  dt: number,
  now = Date.now(),
  rng: () => number = Math.random
): { notice?: string; outcome?: GameOverSummary } {
  const boss = state.boss;
  if (!boss) return {};

  const alivePlayers = state.players.filter((p) => !p.isSpectator);
  boss.pinsRequired = computePinsRequired(alivePlayers.length);

  // 1. Check all eliminated or integrity 0 defeat
  if (alivePlayers.length === 0) {
    return {
      outcome: {
        winner: 'saboteur',
        reason: 'all_eliminated',
        saboteurId: null,
        saboteurName: 'الأخطبوط العملاق',
        completedTasks: state.completedTasks,
        totalCrewTasks: state.totalCrewTasks,
        finalIntegrity: state.integrity,
      },
    };
  }

  // 2. Grab timer check (10s to rescue grabbed player)
  if (boss.grabbedPlayerId && boss.grabEndsAt !== null && now >= boss.grabEndsAt) {
    const victim = state.players.find((p) => p.id === boss.grabbedPlayerId);
    if (victim) victim.isSpectator = true;
    boss.grabbedPlayerId = null;
    boss.grabEndsAt = null;
    return { notice: `🦑 الأخطبوط سحب ${victim?.name ?? 'أحد أفراد الطاقم'} إلى الأعماق!` };
  }

  // 3. Ship tilt physics + crew counter-balance (players move to opposite side of ship center x=1200)
  const center = 1200;
  let balanceOffset = 0;
  if (alivePlayers.length > 0) {
    const avgX = alivePlayers.reduce((sum, p) => sum + p.x, 0) / alivePlayers.length;
    balanceOffset = (avgX - center) / 800; // -1 (left) to +1 (right)
  }

  if (boss.tiltTarget !== 0) {
    // If players stand on the opposite side of tiltTarget, they counter the tilt!
    const counter = boss.tiltTarget * balanceOffset < -0.18 ? -boss.tiltTarget * 0.65 : 0;
    const desired = boss.tiltTarget * 0.85 + counter;
    boss.shipTilt += (desired - boss.shipTilt) * Math.min(1, dt * 1.8);
    if (Math.abs(boss.shipTilt) > 0.65) {
      const updated = applyIntegrityChange(state.integrity, -1.6 * dt);
      state.integrity = updated.integrity;
      state.floodLevel = updated.floodLevel;
    }
  } else {
    boss.shipTilt += (0 - boss.shipTilt) * Math.min(1, dt * 2.5);
  }

  // 4. Broken planks passively drain ship integrity
  if (boss.brokenPlanks > 0) {
    const updated = applyIntegrityChange(state.integrity, -boss.brokenPlanks * 0.9 * dt);
    state.integrity = updated.integrity;
    state.floodLevel = updated.floodLevel;
  }

  // 5. Periodic tentacle attacks
  let notice: string | undefined;
  if (now >= boss.attackCooldownAt) {
    boss.attackCooldownAt = now + (boss.stage === 'last_stand' ? 4500 : 7000);
    const activeTentacles = boss.tentacles.filter((t) => !t.severed);

    if (boss.stage === 'last_stand') {
      boss.tiltTarget = rng() < 0.5 ? -1 : 1;
      boss.brokenPlanks = Math.min(3, boss.brokenPlanks + 1);
      notice = '🌊 الأخطبوط يحتضر ويضرب السفينة بعنف! اصمدوا!';
    } else if (activeTentacles.length > 0) {
      const attacker = activeTentacles[Math.floor(rng() * activeTentacles.length)]!;
      if (attacker.role === 'deck_slam') {
        boss.brokenPlanks = Math.min(3, boss.brokenPlanks + 1);
        const updated = applyIntegrityChange(state.integrity, -4);
        state.integrity = updated.integrity;
        state.floodLevel = updated.floodLevel;
        notice = '💥 ذراع السطح حطّم ألواحاً! رمّموا السطح بسرعة!';
      } else if (attacker.role === 'ship_tilt') {
        boss.tiltTarget = rng() < 0.5 ? -1 : 1;
        notice =
          boss.tiltTarget > 0
            ? '⚖️ السفينة تميل لليمين! تجمّعوا في الجهة اليسرى!'
            : '⚖️ السفينة تميل لليسار! تجمّعوا في الجهة اليمنى!';
      } else if (attacker.role === 'grabber' && !boss.grabbedPlayerId && alivePlayers.length >= 2) {
        const target = alivePlayers[Math.floor(rng() * alivePlayers.length)]!;
        boss.grabbedPlayerId = target.id;
        boss.grabEndsAt = now + BOSS_GRAB_DURATION_MS;
        notice = `🚨 ذراع الأخطبوط خطف ${target.name}! أنقذوه خلال 10 ثوانٍ!`;
      }
    }
  }

  // 6. Stage transitions
  if (boss.stage === 'tentacles' && boss.tentacles.every((t) => t.severed)) {
    boss.stage = 'head';
    boss.tiltTarget = 0;
    boss.grabbedPlayerId = null;
    boss.grabEndsAt = null;
    notice = '🎯 تم قطع الأذرع الثلاثة! اشحنوا المدفع الرئيسي واضربوا الرأس!';
  } else if (boss.stage === 'head' && boss.headHp <= 0) {
    boss.stage = 'last_stand';
    boss.lastStandEndsAt = now + BOSS_LAST_STAND_SEC * 1000;
    notice = '🔥 الأخطبوط يحتضر! اصمدوا 45 ثانية حتى نربطه ونسحبه للميناء!';
  } else if (
    boss.stage === 'last_stand' &&
    boss.lastStandEndsAt !== null &&
    now >= boss.lastStandEndsAt
  ) {
    return {
      outcome: {
        winner: 'crew',
        reason: 'boss_defeated',
        saboteurId: null,
        saboteurName: 'الأخطبوط العملاق',
        completedTasks: state.completedTasks,
        totalCrewTasks: state.totalCrewTasks,
        finalIntegrity: Math.round(state.integrity),
      },
    };
  }

  if (state.integrity <= 0) {
    return {
      outcome: {
        winner: 'saboteur',
        reason: 'integrity_zero',
        saboteurId: null,
        saboteurName: 'الأخطبوط العملاق',
        completedTasks: state.completedTasks,
        totalCrewTasks: state.totalCrewTasks,
        finalIntegrity: 0,
      },
    };
  }

  return { notice };
}

export function handleBossAction(
  state: RoomState,
  player: PlayerState,
  action:
    | 'pin_tentacle'
    | 'strike_tentacle'
    | 'repair_plank'
    | 'rescue_player'
    | 'charge_cannon'
    | 'fire_cannon',
  tentacleId?: number
): { ok: boolean; notice?: string } {
  const boss = state.boss;
  if (!boss || player.isSpectator) return { ok: false };
  if (boss.grabbedPlayerId === player.id) return { ok: false };

  if (action === 'pin_tentacle') {
    const t =
      tentacleId !== undefined
        ? boss.tentacles.find((x) => x.id === tentacleId && !x.severed)
        : boss.tentacles.find((x) => !x.severed);
    if (!t) return { ok: false };
    if (!t.pinnedBy.includes(player.id)) {
      t.pinnedBy.push(player.id);
    }
    return { ok: true, notice: `🕸️ ${player.name} ثبّت ${t.nameAr} بالشبكة!` };
  }

  if (action === 'strike_tentacle') {
    const t =
      tentacleId !== undefined
        ? boss.tentacles.find((x) => x.id === tentacleId && !x.severed)
        : boss.tentacles.find((x) => !x.severed && x.pinnedBy.length >= boss.pinsRequired);
    if (!t) return { ok: false };
    // Full damage if pinned, light chip damage if not pinned
    const dmg = t.pinnedBy.length >= boss.pinsRequired ? 55 : 20;
    t.hp = Math.max(0, t.hp - dmg);
    if (t.hp === 0) {
      t.severed = true;
      t.pinnedBy = [];
      if (t.role === 'ship_tilt') boss.tiltTarget = 0;
      return { ok: true, notice: `⚔️ تم قطع ${t.nameAr}!` };
    }
    return { ok: true };
  }

  if (action === 'repair_plank') {
    if (boss.brokenPlanks <= 0) return { ok: false };
    boss.brokenPlanks -= 1;
    const updated = applyIntegrityChange(state.integrity, 5);
    state.integrity = updated.integrity;
    state.floodLevel = updated.floodLevel;
    return { ok: true, notice: `🪵 ${player.name} رمّم لوحاً محطماً (+5% سلامة)!` };
  }

  if (action === 'rescue_player') {
    if (!boss.grabbedPlayerId) return { ok: false };
    const rescued = state.players.find((p) => p.id === boss.grabbedPlayerId);
    boss.grabbedPlayerId = null;
    boss.grabEndsAt = null;
    return { ok: true, notice: `🛟 ${player.name} أنقذ ${rescued?.name ?? 'زميله'} من قبضة الأخطبوط!` };
  }

  if (action === 'charge_cannon') {
    if (boss.stage !== 'head') return { ok: false };
    boss.cannonCharge = Math.min(100, boss.cannonCharge + 35);
    return { ok: true };
  }

  if (action === 'fire_cannon') {
    if (boss.stage !== 'head' || boss.cannonCharge < 100) return { ok: false };
    boss.cannonCharge = 0;
    boss.headHp = Math.max(0, boss.headHp - 100);
    return { ok: true, notice: `💣 إصابة مباشرة بالمدفع! طاقة رأس الأخطبوط: ${boss.headHp}/${boss.headMaxHp}` };
  }

  return { ok: false };
}
