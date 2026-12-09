import { describe, it, expect } from 'vitest';
import { BOSS_GRAB_DURATION_MS, BOSS_LAST_STAND_SEC, GamePhase } from '@abyss/shared';
import { RoomManager } from '../src/roomManager.js';
import {
  computePinsRequired,
  handleBossAction,
  initBossFight,
  stepBossFight,
} from '../src/bossEngine.js';

function makeBossRoom(playerCount: number) {
  const manager = new RoomManager();
  const created = manager.createRoom('s1', 'فارس', '#ef4444', true);
  const code = created.data!.room.code;
  const names = ['سارة', 'عمر', 'ندى', 'كريم', 'ليلى'];
  for (let i = 2; i <= playerCount; i++) {
    manager.joinRoom(`s${i}`, code, names[i - 2]!, '');
  }
  const managed = manager.getRoom(code)!;
  return { manager, managed };
}

describe('Phase 5 — Giant Octopus Boss Engine', () => {
  it('revives all spectators & ejected Saboteur and scales pin requirement for 3 vs 4-6 players', () => {
    expect(computePinsRequired(1)).toBe(1);
    expect(computePinsRequired(3)).toBe(1);
    expect(computePinsRequired(4)).toBe(2);
    expect(computePinsRequired(6)).toBe(2);

    const { managed } = makeBossRoom(3);
    managed.state.players[0]!.isSpectator = true;
    managed.state.players[1]!.isSpectator = true;

    const boss = initBossFight(managed.state, 1000);
    expect(managed.state.players.every((p) => !p.isSpectator)).toBe(true);
    expect(boss.pinsRequired).toBe(1);
    expect(boss.tentacles).toHaveLength(3);
  });

  it('progresses through all 3 stages: sever 3 tentacles -> cannon head -> 45s last stand -> boss_defeated', () => {
    const { managed } = makeBossRoom(3);
    const now = 10_000;
    managed.state.phase = GamePhase.BOSS_FIGHT;
    managed.state.boss = initBossFight(managed.state, now);
    const p1 = managed.state.players[0]!;
    const p2 = managed.state.players[1]!;

    // Stage 1: Pin & sever all 3 tentacles
    for (const t of managed.state.boss.tentacles) {
      expect(handleBossAction(managed.state, p1, 'pin_tentacle', t.id).ok).toBe(true);
      expect(handleBossAction(managed.state, p2, 'strike_tentacle', t.id).ok).toBe(true);
      expect(handleBossAction(managed.state, p2, 'strike_tentacle', t.id).ok).toBe(true);
      expect(t.severed).toBe(true);
    }

    stepBossFight(managed.state, 0.05, now + 5000);
    expect(managed.state.boss.stage).toBe('head');

    // Stage 2: Charge & fire main cannon 3 times to deplete 300 headHp
    for (let blast = 0; blast < 3; blast++) {
      handleBossAction(managed.state, p1, 'charge_cannon');
      handleBossAction(managed.state, p1, 'charge_cannon');
      handleBossAction(managed.state, p1, 'charge_cannon');
      expect(managed.state.boss.cannonCharge).toBe(100);
      expect(handleBossAction(managed.state, p2, 'fire_cannon').ok).toBe(true);
    }
    expect(managed.state.boss.headHp).toBe(0);

    // Transitions to Stage 3: Last Stand (45s)
    stepBossFight(managed.state, 0.05, now + 6000);
    expect(managed.state.boss.stage).toBe('last_stand');

    // Survive 45s -> Crew victory (boss_defeated / towed to port!)
    const winStep = stepBossFight(
      managed.state,
      0.05,
      now + 6000 + BOSS_LAST_STAND_SEC * 1000 + 100
    );
    expect(winStep.outcome?.winner).toBe('crew');
    expect(winStep.outcome?.reason).toBe('boss_defeated');
  });

  it('handles grab rescue before 10s, grab elimination after 10s, broken plank repair, and integrity-zero defeat', () => {
    const { managed } = makeBossRoom(3);
    const now = 20_000;
    managed.state.phase = GamePhase.BOSS_FIGHT;
    managed.state.boss = initBossFight(managed.state, now);
    const p1 = managed.state.players[0]!;
    const p2 = managed.state.players[1]!;

    // Rescue grabbed player before 10s
    managed.state.boss.grabbedPlayerId = p1.id;
    managed.state.boss.grabEndsAt = now + BOSS_GRAB_DURATION_MS;
    expect(handleBossAction(managed.state, p2, 'rescue_player').ok).toBe(true);
    expect(managed.state.boss.grabbedPlayerId).toBeNull();
    expect(p1.isSpectator).toBe(false);

    // Fail to rescue after 10s -> becomes spectator
    managed.state.boss.grabbedPlayerId = p1.id;
    managed.state.boss.grabEndsAt = now + BOSS_GRAB_DURATION_MS;
    stepBossFight(managed.state, 0.05, now + BOSS_GRAB_DURATION_MS + 100);
    expect(p1.isSpectator).toBe(true);

    // Repair broken plank restores +5 integrity
    managed.state.integrity = 60;
    managed.state.boss.brokenPlanks = 1;
    expect(handleBossAction(managed.state, p2, 'repair_plank').ok).toBe(true);
    expect(managed.state.boss.brokenPlanks).toBe(0);
    expect(managed.state.integrity).toBe(65);

    // Integrity 0 -> Defeat
    managed.state.integrity = 0;
    const lossStep = stepBossFight(managed.state, 0.05, now + 15_000);
    expect(lossStep.outcome?.winner).toBe('saboteur');
    expect(lossStep.outcome?.reason).toBe('integrity_zero');
  });
});
