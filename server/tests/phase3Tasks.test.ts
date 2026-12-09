import { describe, it, expect } from 'vitest';
import {
  GamePhase,
  getEffectiveTask,
  getTaskDefinition,
  SHIP_MAP,
  SPEED_BOOST_DURATION_MS,
  TASK_DEFINITIONS,
} from '@abyss/shared';
import { RoomManager } from '../src/roomManager.js';
import { stepRoomSimulation } from '../src/gameLoop.js';
import { applySpecialTaskEffect } from '../src/specialTasks.js';

describe('Phase 3 — All 25 Tasks, Sabotaged Variants & Special Behaviors', () => {
  it('defines all 25 unique tasks (1..25) with 1.5x sabotaged variants and map spots', () => {
    expect(TASK_DEFINITIONS).toHaveLength(25);
    const ids = new Set(TASK_DEFINITIONS.map((t) => t.id));
    expect(ids.size).toBe(25);

    for (let id = 1; id <= 25; id++) {
      const def = getTaskDefinition(id);
      expect(def).toBeDefined();
      expect(def!.icon.length).toBeGreaterThan(0);
      expect(def!.flavorAr.length).toBeGreaterThan(4);
      expect(SHIP_MAP.task_spots.some((s) => s.id === id)).toBe(true);

      const sab = getEffectiveTask(def!, true);
      expect(sab.duration).toBe(Math.round(def!.duration * 1.5));
      expect(sab.reward).toBeGreaterThan(def!.reward);
      expect(sab.flavorAr).toBe(def!.sabotaged.flavorAr);
    }
  });

  it('Task #23 (cook_meal) boosts movement speed for everyone for 20 seconds', () => {
    const manager = new RoomManager();
    const created = manager.createRoom('s1', 'فارس', '#ef4444', true);
    const code = created.data!.room.code;
    expect(manager.startGame('s1', true).ok).toBe(true);
    const managed = manager.getRoom(code)!;
    managed.state.phase = GamePhase.PLAYING;

    const now = Date.now();
    const effect = applySpecialTaskEffect(23, managed.state, now);
    expect(effect.speedBoostApplied).toBe(true);
    expect(effect.broadcastAll).toBe(true);
    expect(managed.state.speedBoostEndsAt).toBe(now + SPEED_BOOST_DURATION_MS);

    // Measure player speed with boost vs after boost expires
    const p = managed.state.players[0]!;
    manager.setPlayerInput('s1', { moveX: 1, moveY: 0, interact: false, seq: 1 });
    const boostedSim = stepRoomSimulation(managed, 0.05, now + 1000);
    expect(boostedSim.snapshot.speedBoostActive).toBe(true);
    const boostedVx = p.vx;

    const expiredSim = stepRoomSimulation(managed, 0.05, now + SPEED_BOOST_DURATION_MS + 500);
    expect(expiredSim.snapshot.speedBoostActive).toBe(false);
    expect(p.vx).toBeLessThan(boostedVx);
  });

  it('Task #25 (check_maps) reveals decks with active sabotages', () => {
    const manager = new RoomManager();
    const created = manager.createRoom('s1', 'فارس', '#ef4444', true);
    const code = created.data!.room.code;
    const managed = manager.getRoom(code)!;

    // No sabotages
    const clean = applySpecialTaskEffect(25, managed.state);
    expect(clean.revealedDecks).toEqual([]);

    // Sabotage Task #1 (Hold, deck 2) and Task #19 (Upper Deck, deck 0)
    managed.state.sabotagedTaskIds = [1, 19];
    const detected = applySpecialTaskEffect(25, managed.state);
    expect(detected.revealedDecks).toEqual([0, 2]);
    expect(detected.notice?.message).toContain('السطح العلوي');
    expect(detected.notice?.message).toContain('العنبر');
  });
});
