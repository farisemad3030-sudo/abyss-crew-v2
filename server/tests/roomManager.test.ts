import { describe, it, expect, beforeEach } from 'vitest';
import { GamePhase, MAX_PLAYERS } from '@abyss/shared';
import { RoomManager } from '../src/roomManager.js';

describe('RoomManager', () => {
  let manager: RoomManager;

  beforeEach(() => {
    manager = new RoomManager();
  });

  it('creates a room with a 4-letter code and assigns host', () => {
    const res = manager.createRoom('s1', 'فارس', '#ef4444');
    expect(res.ok).toBe(true);
    expect(res.data?.room.code).toMatch(/^[A-Z]{4}$/);
    expect(res.data?.room.players).toHaveLength(1);
    expect(res.data?.room.players[0]?.isHost).toBe(true);
  });

  it('rejects names shorter than 2 characters', () => {
    const res = manager.createRoom('s1', 'أ', '#ef4444');
    expect(res.ok).toBe(false);
    expect(res.error).toBe('INVALID_NAME');
  });

  it('rejects starting with fewer than 3 players in normal mode', () => {
    const created = manager.createRoom('s1', 'فارس', '#ef4444', false);
    const code = created.data!.room.code;
    manager.joinRoom('s2', code, 'أحمد', '#3b82f6');

    const startRes = manager.startGame('s1', false);
    expect(startRes.ok).toBe(false);
    expect(startRes.error).toBe('NOT_ENOUGH_PLAYERS');
  });

  it('allows starting with 3 to 6 players and rejects a 7th player', () => {
    const created = manager.createRoom('s1', 'لاعب1', '#ef4444');
    const code = created.data!.room.code;

    for (let i = 2; i <= MAX_PLAYERS; i++) {
      const joined = manager.joinRoom(`s${i}`, code, `لاعب${i}`, '');
      expect(joined.ok).toBe(true);
    }

    // 7th player must be rejected
    const seventh = manager.joinRoom('s7', code, 'لاعب7', '');
    expect(seventh.ok).toBe(false);
    expect(seventh.error).toBe('ROOM_FULL');

    // Non-host cannot start
    const nonHostStart = manager.startGame('s2');
    expect(nonHostStart.ok).toBe(false);
    expect(nonHostStart.error).toBe('NOT_HOST');

    // Host can start with 6 players (transitions to ROLE_REVEAL first)
    const hostStart = manager.startGame('s1');
    expect(hostStart.ok).toBe(true);
    expect(manager.getRoom(code)?.state.phase).toBe(GamePhase.ROLE_REVEAL);
  });

  it('supports ?dev=1 solo start and adding/removing bots up to 6 players', () => {
    const created = manager.createRoom('s1', 'المطور', '#ef4444', true);
    const code = created.data!.room.code;

    expect(manager.devAddBot('s1').ok).toBe(true);
    expect(manager.devAddBot('s1').ok).toBe(true);
    expect(manager.getRoom(code)?.state.players).toHaveLength(3);

    expect(manager.devRemoveBot('s1').ok).toBe(true);
    expect(manager.getRoom(code)?.state.players).toHaveLength(2);

    // Solo/dev start allowed with < 3 players
    const startRes = manager.startGame('s1', true);
    expect(startRes.ok).toBe(true);
  });

  it('transfers host when host leaves lobby', () => {
    const created = manager.createRoom('s1', 'فارس', '#ef4444');
    const code = created.data!.room.code;
    manager.joinRoom('s2', code, 'كريم', '#3b82f6');

    manager.leaveRoom('s1');
    const room = manager.getRoom(code);
    expect(room?.state.players).toHaveLength(1);
    expect(room?.state.players[0]?.name).toBe('كريم');
    expect(room?.state.players[0]?.isHost).toBe(true);
  });

  it('allows reconnecting mid-game by the same player name', () => {
    const created = manager.createRoom('s1', 'فارس', '#ef4444');
    const code = created.data!.room.code;
    manager.joinRoom('s2', code, 'سارة', '#3b82f6');
    manager.joinRoom('s3', code, 'عمر', '#22c55e');
    expect(manager.startGame('s1').ok).toBe(true);

    // Move player s2 and disconnect
    const room = manager.getRoom(code)!;
    const sara = room.state.players.find((p) => p.name === 'سارة')!;
    sara.x = 777;
    manager.leaveRoom('s2');
    expect(sara.connected).toBe(false);

    // Newcomer rejected mid-game
    const newcomer = manager.joinRoom('s9', code, 'غريب', '#a855f7');
    expect(newcomer.ok).toBe(false);
    expect(newcomer.error).toBe('GAME_IN_PROGRESS');

    // Reconnect with same name succeeds and preserves ID + position
    const reconn = manager.joinRoom('s2_new', code, 'سارة', '#3b82f6');
    expect(reconn.ok).toBe(true);
    expect(reconn.data?.reconnected).toBe(true);
    expect(reconn.data?.playerId).toBe(sara.id);
    expect(sara.x).toBe(777);
    expect(sara.connected).toBe(true);
  });

  it('keeps an active room alive during the grace period when sole human reloads', () => {
    const created = manager.createRoom('s1', 'فارس', '#ef4444', true);
    const code = created.data!.room.code;
    manager.devAddBot('s1');
    manager.devAddBot('s1');
    expect(manager.startGame('s1').ok).toBe(true);

    // Sole human disconnects (page reload)
    const leaveRes = manager.leaveRoom('s1');
    expect(leaveRes?.deleted).toBe(false);
    expect(manager.getRoom(code)).toBeDefined();

    // Reconnects within grace period
    const reconn = manager.joinRoom('s1_reloaded', code, 'فارس', '#ef4444');
    expect(reconn.ok).toBe(true);
    expect(reconn.data?.reconnected).toBe(true);
  });
});
