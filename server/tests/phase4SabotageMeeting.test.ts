import { describe, it, expect, beforeEach } from 'vitest';
import {
  BLACKOUT_DURATION_MS,
  GamePhase,
  INNOCENT_EJECT_PENALTY,
  LEAK_INTEGRITY_DAMAGE,
  MAX_ACTIVE_SABOTAGES,
  SABOTAGE_CHANNEL_MS,
  SABOTAGE_COOLDOWN_MS,
  SHIP_MAP,
} from '@abyss/shared';
import { RoomManager } from '../src/roomManager.js';
import { stepRoomSimulation } from '../src/gameLoop.js';
import { tallyVotes } from '../src/meetingEngine.js';

function setupPlayingRoom(manager: RoomManager, playerCount = 4) {
  const created = manager.createRoom('s1', 'فارس', '#ef4444');
  const code = created.data!.room.code;
  const names = ['سارة', 'عمر', 'ندى', 'كريم', 'ليلى'];
  for (let i = 2; i <= playerCount; i++) {
    manager.joinRoom(`s${i}`, code, names[i - 2]!, '');
  }
  expect(manager.startGame('s1').ok).toBe(true);
  const managed = manager.getRoom(code)!;
  managed.state.phase = GamePhase.PLAYING;
  const sabId = managed.saboteurId!;
  const sabPlayer = managed.state.players.find((p) => p.id === sabId)!;
  const sabSock = managed.playerIdToSocket.get(sabId)!;
  const crewPlayers = managed.state.players.filter((p) => p.id !== sabId);
  return { code, managed, sabId, sabPlayer, sabSock, crewPlayers };
}

describe('Phase 4 — Saboteur Abilities, Meetings, Voting & 3-Player Edge Case', () => {
  let manager: RoomManager;

  beforeEach(() => {
    manager = new RoomManager();
  });

  it('channels sabotage for 4s, interrupts on movement, enforces 30s cooldown, and wins at 5 active sabotages', () => {
    const { managed, sabPlayer, sabSock } = setupPlayingRoom(manager, 4);
    const now = Date.now();
    const spot = SHIP_MAP.task_spots[0]!;
    sabPlayer.x = spot.x;
    sabPlayer.y = spot.y;
    sabPlayer.deck = spot.deck;

    // Start sabotage channel
    expect(manager.startSabotage(sabSock, spot.id, now).ok).toBe(true);

    // Moving interrupts the channel
    manager.setPlayerInput(sabSock, { moveX: 1, moveY: 0, interact: false, seq: 1 });
    const interrupted = stepRoomSimulation(managed, 0.05, now + 1000);
    expect(interrupted.sabotageCancelled).toBe(true);
    expect(managed.state.sabotagedTaskIds).toHaveLength(0);

    // Stand still and complete channel after 4s
    manager.setPlayerInput(sabSock, { moveX: 0, moveY: 0, interact: false, seq: 2 });
    expect(manager.startSabotage(sabSock, spot.id, now + 1100).ok).toBe(true);
    const doneSim = stepRoomSimulation(managed, 0.05, now + 1100 + SABOTAGE_CHANNEL_MS + 50);
    expect(doneSim.sabotageCompletedTaskId).toBe(spot.id);
    expect(managed.state.sabotagedTaskIds).toContain(spot.id);

    // Immediately trying again must fail with ON_COOLDOWN (30s)
    const spot2 = SHIP_MAP.task_spots[1]!;
    sabPlayer.x = spot2.x;
    sabPlayer.y = spot2.y;
    sabPlayer.deck = spot2.deck;
    const cdFail = manager.startSabotage(sabSock, spot2.id, now + 1100 + SABOTAGE_CHANNEL_MS + 500);
    expect(cdFail.ok).toBe(false);
    expect(cdFail.error).toBe('ON_COOLDOWN');

    // After 30s cooldown passes, allowed again
    const afterCd = now + 1100 + SABOTAGE_CHANNEL_MS + SABOTAGE_COOLDOWN_MS + 100;
    expect(manager.startSabotage(sabSock, spot2.id, afterCd).ok).toBe(true);

    // Reaching 5 active unrepaired sabotages triggers Saboteur win
    managed.state.sabotagedTaskIds = [1, 2, 3, 4, 5];
    expect(managed.state.sabotagedTaskIds.length).toBe(MAX_ACTIVE_SABOTAGES);
    const winSim = stepRoomSimulation(managed, 0.05, afterCd + 50);
    expect(winSim.phaseChanged).toBe(true);
    expect(managed.state.phase).toBe(GamePhase.GAME_OVER);
    expect(managed.state.gameOver?.winner).toBe('saboteur');
    expect(managed.state.gameOver?.reason).toBe('sabotage_overload');
  });

  it('supports leak, 15s blackout, and secret vent teleport for Saboteur only', () => {
    const { managed, sabPlayer, sabSock, crewPlayers } = setupPlayingRoom(manager, 4);
    const crewSock = managed.playerIdToSocket.get(crewPlayers[0]!.id)!;
    const now = Date.now();

    // Crew forbidden
    expect(manager.triggerLeak(crewSock, now).error).toBe('NOT_SABOTEUR');
    expect(manager.triggerBlackout(crewSock, now).error).toBe('NOT_SABOTEUR');

    // Leak reduces integrity by 12%
    expect(manager.triggerLeak(sabSock, now).ok).toBe(true);
    expect(managed.state.integrity).toBe(100 - LEAK_INTEGRITY_DAMAGE);
    expect(manager.triggerLeak(sabSock, now + 1000).error).toBe('ON_COOLDOWN');

    // Blackout lasts 15s
    expect(manager.triggerBlackout(sabSock, now).ok).toBe(true);
    expect(managed.state.blackoutEndsAt).toBe(now + BLACKOUT_DURATION_MS);

    // Secret vent teleports to paired deck
    const vent = SHIP_MAP.vents[0]!;
    const targetVent = SHIP_MAP.vents.find((v) => v.id === vent.targetVentId)!;
    sabPlayer.x = vent.x;
    sabPlayer.y = SHIP_MAP.deckFloors[vent.deck];
    sabPlayer.deck = vent.deck;
    expect(manager.useVent(sabSock, now).ok).toBe(true);
    expect(sabPlayer.deck).toBe(targetVent.deck);
    expect(sabPlayer.x).toBe(targetVent.x);
  });

  it('tallies votes accurately for majority, tie, and skip', () => {
    const { managed, sabId, crewPlayers } = setupPlayingRoom(manager, 4);

    // Tie
    const tieVotes = new Map<string, string | 'skip'>([
      [crewPlayers[0]!.id, sabId],
      [crewPlayers[1]!.id, crewPlayers[0]!.id],
    ]);
    const tieRes = tallyVotes(tieVotes, managed.state.players, sabId);
    expect(tieRes.isTie).toBe(true);
    expect(tieRes.ejectedPlayerId).toBeNull();

    // Skip wins
    const skipVotes = new Map<string, string | 'skip'>([
      [crewPlayers[0]!.id, 'skip'],
      [crewPlayers[1]!.id, 'skip'],
      [crewPlayers[2]!.id, sabId],
    ]);
    const skipRes = tallyVotes(skipVotes, managed.state.players, sabId);
    expect(skipRes.wasSkip).toBe(true);
    expect(skipRes.ejectedPlayerId).toBeNull();

    // Saboteur majority
    const ejectVotes = new Map<string, string | 'skip'>([
      [crewPlayers[0]!.id, sabId],
      [crewPlayers[1]!.id, sabId],
      [sabId, 'skip'],
    ]);
    const ejectRes = tallyVotes(ejectVotes, managed.state.players, sabId);
    expect(ejectRes.ejectedPlayerId).toBe(sabId);
    expect(ejectRes.wasSaboteur).toBe(true);
  });

  it('ejecting Saboteur transitions to BOSS_INTRO; ejecting innocent in 3-player game triggers Saboteur win', () => {
    // 1. Ejecting Saboteur in 4-player game -> BOSS_INTRO
    const r4 = setupPlayingRoom(manager, 4);
    const now = Date.now();
    const callerSock = r4.managed.playerIdToSocket.get(r4.crewPlayers[0]!.id)!;
    expect(manager.callMeeting(callerSock, now).ok).toBe(true);
    // Bell cannot be used twice
    expect(r4.crewPlayers[0]!.usedEmergencyBell).toBe(true);

    // Advance discussion -> voting
    expect(manager.advanceMeetingStage(r4.managed, now + 46_000)).toBe(true);
    expect(r4.managed.state.meeting?.stage).toBe('voting');

    for (const p of r4.managed.state.players) {
      const sock = r4.managed.playerIdToSocket.get(p.id)!;
      manager.castMeetingVote(sock, r4.sabId, now + 47_000);
    }
    expect(r4.managed.state.meeting?.stage).toBe('result');
    expect(manager.advanceMeetingStage(r4.managed, now + 52_000)).toBe(true);
    expect(r4.managed.state.phase).toBe(GamePhase.BOSS_INTRO);

    // 2. 3-player game: ejecting 1 innocent -> -10% integrity, spectator, and 1v1 Saboteur win
    const m3 = new RoomManager();
    const r3 = setupPlayingRoom(m3, 3);
    const innocent = r3.crewPlayers[0]!;
    const cSock = r3.managed.playerIdToSocket.get(innocent.id)!;
    expect(m3.callMeeting(cSock, now).ok).toBe(true);
    expect(m3.advanceMeetingStage(r3.managed, now + 46_000)).toBe(true);

    for (const p of r3.managed.state.players) {
      const sock = r3.managed.playerIdToSocket.get(p.id)!;
      m3.castMeetingVote(sock, innocent.id, now + 47_000);
    }
    expect(innocent.isSpectator).toBe(true);
    expect(r3.managed.state.integrity).toBe(100 - INNOCENT_EJECT_PENALTY);

    expect(m3.advanceMeetingStage(r3.managed, now + 52_000)).toBe(true);
    expect(r3.managed.state.phase).toBe(GamePhase.GAME_OVER);
    expect(r3.managed.state.gameOver?.winner).toBe('saboteur');
    expect(r3.managed.state.gameOver?.reason).toBe('saboteur_majority');
  });
});
