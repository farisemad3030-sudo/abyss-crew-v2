import {
  computeFloodLevel,
  CREW_WIN_TASK_RATIO,
  MAX_ACTIVE_SABOTAGES,
  TASK_DEFINITIONS,
  TASKS_PER_PLAYER,
  type AssignedTask,
  type GameOverSummary,
  type PlayerRole,
  type PlayerState,
  type RoomState,
} from '@abyss/shared';
import { hasSaboteurMajority } from './meetingEngine.js';

export interface RoleAssignmentResult {
  saboteurId: string | null;
  roles: Map<string, PlayerRole>;
  tasks: Map<string, AssignedTask[]>;
  totalCrewTasks: number;
  targetTasks: number;
}

function shuffle<T>(items: readonly T[], rng: () => number): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = arr[i]!;
    arr[i] = arr[j]!;
    arr[j] = tmp;
  }
  return arr;
}

export function assignRolesAndTasks(
  players: readonly PlayerState[],
  rng: () => number = Math.random
): RoleAssignmentResult {
  const roles = new Map<string, PlayerRole>();
  const tasks = new Map<string, AssignedTask[]>();

  // In 1-player dev solo mode, keep the solo player as Crew so real tasks can be tested
  let saboteurId: string | null = null;
  if (players.length >= 2) {
    // Prefer choosing from all players randomly
    const chosen = players[Math.floor(rng() * players.length)]!;
    saboteurId = chosen.id;
  }

  for (const p of players) {
    roles.set(p.id, p.id === saboteurId ? 'saboteur' : 'crew');
  }

  // Build a shuffled deck of all 25 task IDs and deal 3 unique tasks per player
  let pool = shuffle(
    TASK_DEFINITIONS.map((d) => d.id),
    rng
  );
  let cursor = 0;

  let totalCrewTasks = 0;

  for (const p of players) {
    const isFake = roles.get(p.id) === 'saboteur';
    const picked = new Set<number>();

    while (picked.size < TASKS_PER_PLAYER) {
      if (cursor >= pool.length) {
        pool = shuffle(
          TASK_DEFINITIONS.map((d) => d.id),
          rng
        );
        cursor = 0;
      }
      const candidate = pool[cursor++]!;
      picked.add(candidate);
    }

    const assigned: AssignedTask[] = Array.from(picked).map((taskId) => ({
      taskId,
      status: 'pending',
      isFake,
      startedAt: null,
      deadlineAt: null,
    }));

    tasks.set(p.id, assigned);
    if (!isFake) {
      totalCrewTasks += assigned.length;
    }
  }

  const targetTasks =
    totalCrewTasks > 0 ? Math.ceil(totalCrewTasks * CREW_WIN_TASK_RATIO) : 0;

  return {
    saboteurId,
    roles,
    tasks,
    totalCrewTasks,
    targetTasks,
  };
}

export function applyIntegrityChange(
  currentIntegrity: number,
  delta: number
): { integrity: number; floodLevel: number } {
  const integrity = Math.max(0, Math.min(100, Math.round(currentIntegrity + delta)));
  const floodLevel = computeFloodLevel(integrity);
  return { integrity, floodLevel };
}

export function evaluatePhase1Outcome(
  state: RoomState,
  saboteurId: string | null
): GameOverSummary | null {
  const saboteurName =
    state.players.find((p) => p.id === saboteurId)?.name ?? 'غير معروف';

  if (state.totalCrewTasks > 0 && state.completedTasks >= state.targetTasks) {
    return {
      winner: 'crew',
      reason: 'tasks_completed',
      saboteurId,
      saboteurName,
      completedTasks: state.completedTasks,
      totalCrewTasks: state.totalCrewTasks,
      finalIntegrity: state.integrity,
    };
  }

  if (state.sabotagedTaskIds.length >= MAX_ACTIVE_SABOTAGES) {
    return {
      winner: 'saboteur',
      reason: 'sabotage_overload',
      saboteurId,
      saboteurName,
      completedTasks: state.completedTasks,
      totalCrewTasks: state.totalCrewTasks,
      finalIntegrity: state.integrity,
    };
  }

  if (hasSaboteurMajority(state.players, saboteurId)) {
    return {
      winner: 'saboteur',
      reason: 'saboteur_majority',
      saboteurId,
      saboteurName,
      completedTasks: state.completedTasks,
      totalCrewTasks: state.totalCrewTasks,
      finalIntegrity: state.integrity,
    };
  }

  if (state.integrity <= 0) {
    return {
      winner: 'saboteur',
      reason: 'integrity_zero',
      saboteurId,
      saboteurName,
      completedTasks: state.completedTasks,
      totalCrewTasks: state.totalCrewTasks,
      finalIntegrity: 0,
    };
  }

  if (state.timeLeftSec <= 0) {
    return {
      winner: 'saboteur',
      reason: 'timeout',
      saboteurId,
      saboteurName,
      completedTasks: state.completedTasks,
      totalCrewTasks: state.totalCrewTasks,
      finalIntegrity: state.integrity,
    };
  }

  return null;
}
