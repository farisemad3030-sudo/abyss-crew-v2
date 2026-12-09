import { GamePhase } from './types.js';

const ALLOWED_TRANSITIONS: Record<GamePhase, readonly GamePhase[]> = {
  [GamePhase.LOBBY]: [GamePhase.ROLE_REVEAL, GamePhase.PLAYING],
  [GamePhase.ROLE_REVEAL]: [GamePhase.PLAYING, GamePhase.LOBBY],
  [GamePhase.PLAYING]: [GamePhase.MEETING, GamePhase.GAME_OVER, GamePhase.LOBBY],
  [GamePhase.MEETING]: [GamePhase.PLAYING, GamePhase.BOSS_INTRO, GamePhase.GAME_OVER],
  [GamePhase.BOSS_INTRO]: [GamePhase.BOSS_FIGHT, GamePhase.GAME_OVER, GamePhase.LOBBY],
  [GamePhase.BOSS_FIGHT]: [GamePhase.GAME_OVER],
  [GamePhase.GAME_OVER]: [GamePhase.LOBBY],
};

export function canTransitionPhase(from: GamePhase, to: GamePhase): boolean {
  return ALLOWED_TRANSITIONS[from].includes(to);
}

export function transitionPhase(from: GamePhase, to: GamePhase): GamePhase {
  if (!canTransitionPhase(from, to)) {
    throw new Error(`Invalid phase transition: ${from} -> ${to}`);
  }
  return to;
}

export function isPlayablePhase(phase: GamePhase): boolean {
  return phase === GamePhase.PLAYING || phase === GamePhase.BOSS_FIGHT;
}
