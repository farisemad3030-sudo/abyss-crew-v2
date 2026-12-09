import type { MeetingResult, PlayerState } from '@abyss/shared';

export function tallyVotes(
  votes: ReadonlyMap<string, string | 'skip'>,
  players: readonly PlayerState[],
  saboteurId: string | null
): MeetingResult {
  const tally: Record<string, number> = {};
  for (const target of votes.values()) {
    tally[target] = (tally[target] ?? 0) + 1;
  }

  const entries = Object.entries(tally);
  if (entries.length === 0) {
    return {
      ejectedPlayerId: null,
      ejectedName: null,
      wasSaboteur: false,
      isTie: false,
      wasSkip: true,
      tally,
    };
  }

  let maxVotes = 0;
  let leaders: string[] = [];
  for (const [target, count] of entries) {
    if (count > maxVotes) {
      maxVotes = count;
      leaders = [target];
    } else if (count === maxVotes) {
      leaders.push(target);
    }
  }

  // Tie -> no ejection
  if (leaders.length !== 1) {
    return {
      ejectedPlayerId: null,
      ejectedName: null,
      wasSaboteur: false,
      isTie: true,
      wasSkip: false,
      tally,
    };
  }

  const winner = leaders[0]!;
  if (winner === 'skip') {
    return {
      ejectedPlayerId: null,
      ejectedName: null,
      wasSaboteur: false,
      isTie: false,
      wasSkip: true,
      tally,
    };
  }

  const ejected = players.find((p) => p.id === winner);
  return {
    ejectedPlayerId: winner,
    ejectedName: ejected?.name ?? 'لاعب',
    wasSaboteur: winner === saboteurId,
    isTie: false,
    wasSkip: false,
    tally,
  };
}

/**
 * In 3-player (or any) game: if the Saboteur is still alive and alive Crew <= 1
 * (e.g., 1v1 parity), Saboteur wins immediately.
 */
export function hasSaboteurMajority(
  players: readonly PlayerState[],
  saboteurId: string | null
): boolean {
  if (!saboteurId || players.length < 3) return false;
  const saboteur = players.find((p) => p.id === saboteurId);
  if (!saboteur || saboteur.isSpectator) return false;

  const aliveCrew = players.filter((p) => p.id !== saboteurId && !p.isSpectator).length;
  return aliveCrew <= 1;
}
