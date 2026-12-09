import { describe, it, expect, beforeEach } from 'vitest';
import {
  computeFloodLevel,
  GamePhase,
  getTaskDefinition,
  SHIP_MAP,
  TASK_DEFINITIONS,
  TASKS_PER_PLAYER,
} from '@abyss/shared';
import {
  applyIntegrityChange,
  assignRolesAndTasks,
  evaluatePhase1Outcome,
} from '../src/taskEngine.js';
import { RoomManager } from '../src/roomManager.js';
import { stepRoomSimulation } from '../src/gameLoop.js';

describe('Phase 2 Task Engine & Win/Loss Rules', () => {
  let manager: RoomManager;

  beforeEach(() => {
    manager = new RoomManager();
  });

  it('has all 25 tasks mapped to the 6 templates', () => {
    expect(TASK_DEFINITIONS).toHaveLength(25);
    const templates = new Set(TASK_DEFINITIONS.map((t) => t.template));
    expect(templates.size).toBe(6);
  });

  it('assigns 1 random saboteur and 3 unique tasks per player (fake for saboteur)', () => {
    const created = manager.createRoom('s1', 'فارس', '#ef4444');
    const code = created.data!.room.code;
    manager.joinRoom('s2', code, 'سارة', '#3b82f6');
    manager.joinRoom('s3', code, 'عمر', '#22c55e');
    manager.joinRoom('s4', code, 'ندى', '#f59e0b');

    const room = manager.getRoom(code)!;
    const res = assignRolesAndTasks(room.state.players, () => 0.26);

    expect(res.saboteurId).not.toBeNull();
    let saboteurCount = 0;
    for (const p of room.state.players) {
      const role = res.roles.get(p.id);
      const list = res.tasks.get(p.id)!;
      expect(list).toHaveLength(TASKS_PER_PLAYER);
      // No duplicate task IDs for the same player
      expect(new Set(list.map((t) => t.taskId)).size).toBe(TASKS_PER_PLAYER);
      if (role === 'saboteur') {
        saboteurCount += 1;
        expect(list.every((t) => t.isFake)).toBe(true);
      } else {
        expect(list.every((t) => !t.isFake)).toBe(true);
      }
    }
    expect(saboteurCount).toBe(1);
    // 3 crew players * 3 tasks = 9 crew tasks; 70% target = ceil(6.3) = 7
    expect(res.totalCrewTasks).toBe(9);
    expect(res.targetTasks).toBe(7);
  });

  it('clamps integrity to 0..100 and raises flood level as integrity drops', () => {
    const full = applyIntegrityChange(100, 15);
    expect(full.integrity).toBe(100);
    expect(full.floodLevel).toBeCloseTo(computeFloodLevel(100), 3);

    const mid = applyIntegrityChange(100, -50);
    expect(mid.integrity).toBe(50);
    expect(mid.floodLevel).toBeGreaterThan(full.floodLevel);

    const sunk = applyIntegrityChange(10, -25);
    expect(sunk.integrity).toBe(0);
    expect(sunk.floodLevel).toBeGreaterThan(mid.floodLevel);
  });

  it('detects Crew win at 70% tasks, Saboteur win at 0 integrity or 0 time', () => {
    const created = manager.createRoom('s1', 'فارس', '#ef4444');
    const code = created.data!.room.code;
    manager.joinRoom('s2', code, 'سارة', '#3b82f6');
    manager.joinRoom('s3', code, 'عمر', '#22c55e');
    const room = manager.getRoom(code)!;
    room.state.totalCrewTasks = 6;
    room.state.targetTasks = 5;
    room.state.integrity = 80;
    room.state.timeLeftSec = 300;
    const sabId = room.state.players[1]!.id;

    // Ongoing
    expect(evaluatePhase1Outcome(room.state, sabId)).toBeNull();

    // Crew wins at targetTasks
    room.state.completedTasks = 5;
    const crewWin = evaluatePhase1Outcome(room.state, sabId);
    expect(crewWin?.winner).toBe('crew');
    expect(crewWin?.reason).toBe('tasks_completed');

    // Saboteur wins at integrity 0
    room.state.completedTasks = 2;
    room.state.integrity = 0;
    const integrityLoss = evaluatePhase1Outcome(room.state, sabId);
    expect(integrityLoss?.winner).toBe('saboteur');
    expect(integrityLoss?.reason).toBe('integrity_zero');

    // Saboteur wins on timeout
    room.state.integrity = 40;
    room.state.timeLeftSec = 0;
    const timeoutLoss = evaluatePhase1Outcome(room.state, sabId);
    expect(timeoutLoss?.winner).toBe('saboteur');
    expect(timeoutLoss?.reason).toBe('timeout');
  });

  it('authoritatively handles task start, completion, timeout penalty, fake tasks, and return to lobby', () => {
    const created = manager.createRoom('s1', 'فارس', '#ef4444');
    const code = created.data!.room.code;
    manager.joinRoom('s2', code, 'سارة', '#3b82f6');
    manager.joinRoom('s3', code, 'عمر', '#22c55e');
    expect(manager.startGame('s1').ok).toBe(true);

    const managed = manager.getRoom(code)!;
    // Advance from ROLE_REVEAL to PLAYING
    managed.state.phase = GamePhase.PLAYING;
    managed.state.integrity = 70;

    // Pick a crew player and the saboteur
    const crewPlayer = managed.state.players.find((p) => managed.roles.get(p.id) === 'crew')!;
    const crewSock = managed.playerIdToSocket.get(crewPlayer.id)!;
    const crewTasks = managed.tasks.get(crewPlayer.id)!;
    const firstTaskId = crewTasks[0]!.taskId;
    const firstSpot = SHIP_MAP.task_spots.find((s) => s.id === firstTaskId)!;
    const firstDef = getTaskDefinition(firstTaskId)!;

    // Move crew player to task spot and start
    crewPlayer.x = firstSpot.x;
    crewPlayer.y = firstSpot.y;
    crewPlayer.deck = firstSpot.deck;
    const startRes = manager.startTask(crewSock, firstTaskId);
    expect(startRes.ok).toBe(true);
    expect(crewPlayer.workingTaskId).toBe(firstTaskId);

    // Complete task -> integrity increases & completedTasks increments
    const compRes = manager.completeTask(crewSock, firstTaskId, true);
    expect(compRes.ok).toBe(true);
    expect(managed.state.completedTasks).toBe(1);
    expect(managed.state.integrity).toBe(70 + firstDef.reward);
    expect(crewPlayer.workingTaskId).toBeNull();

    // Start second crew task and simulate server timeout
    const secondTaskId = crewTasks[1]!.taskId;
    const secondSpot = SHIP_MAP.task_spots.find((s) => s.id === secondTaskId)!;
    const secondDef = getTaskDefinition(secondTaskId)!;
    crewPlayer.x = secondSpot.x;
    crewPlayer.y = secondSpot.y;
    crewPlayer.deck = secondSpot.deck;
    expect(manager.startTask(crewSock, secondTaskId).ok).toBe(true);

    const integrityBeforeTimeout = managed.state.integrity;
    const futureNow = Date.now() + (secondDef.duration + 2) * 1000;
    const sim = stepRoomSimulation(managed, 0.05, futureNow);
    expect(sim.timeouts).toHaveLength(1);
    expect(sim.timeouts[0]?.taskId).toBe(secondTaskId);
    expect(managed.state.integrity).toBe(integrityBeforeTimeout - secondDef.penalty);
    expect(crewPlayer.workingTaskId).toBeNull();

    // Saboteur fake task does NOT affect integrity or completedTasks
    const sabPlayer = managed.state.players.find((p) => managed.roles.get(p.id) === 'saboteur')!;
    const sabSock = managed.playerIdToSocket.get(sabPlayer.id)!;
    const sabTaskId = managed.tasks.get(sabPlayer.id)![0]!.taskId;
    const sabSpot = SHIP_MAP.task_spots.find((s) => s.id === sabTaskId)!;
    sabPlayer.x = sabSpot.x;
    sabPlayer.y = sabSpot.y;
    sabPlayer.deck = sabSpot.deck;

    const integrityBeforeFake = managed.state.integrity;
    const completedBeforeFake = managed.state.completedTasks;
    expect(manager.startTask(sabSock, sabTaskId).ok).toBe(true);
    expect(sabPlayer.workingTaskId).toBe(sabTaskId); // Same visual working state!
    const fakeComp = manager.completeTask(sabSock, sabTaskId, true);
    expect(fakeComp.ok).toBe(true);
    expect(fakeComp.isFake).toBe(true);
    expect(managed.state.integrity).toBe(integrityBeforeFake);
    expect(managed.state.completedTasks).toBe(completedBeforeFake);

    // Trigger GAME_OVER and test returnToLobby
    managed.state.timeLeftSec = 0;
    const endSim = stepRoomSimulation(managed, 0.05, futureNow + 50);
    expect(endSim.phaseChanged).toBe(true);
    expect(managed.state.phase).toBe(GamePhase.GAME_OVER);
    expect(manager.returnToLobby('s1').ok).toBe(true);
    expect(managed.state.phase).toBe(GamePhase.LOBBY);
  });
});
