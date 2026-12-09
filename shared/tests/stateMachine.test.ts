import { describe, it, expect } from 'vitest';
import {
  canTransitionPhase,
  GamePhase,
  isPlayablePhase,
  transitionPhase,
} from '../src/index.js';

describe('GamePhase State Machine', () => {
  it('allows valid forward lifecycle transitions', () => {
    expect(canTransitionPhase(GamePhase.LOBBY, GamePhase.ROLE_REVEAL)).toBe(true);
    expect(canTransitionPhase(GamePhase.LOBBY, GamePhase.PLAYING)).toBe(true);
    expect(transitionPhase(GamePhase.ROLE_REVEAL, GamePhase.PLAYING)).toBe(GamePhase.PLAYING);
    expect(transitionPhase(GamePhase.PLAYING, GamePhase.MEETING)).toBe(GamePhase.MEETING);
    expect(transitionPhase(GamePhase.MEETING, GamePhase.BOSS_INTRO)).toBe(GamePhase.BOSS_INTRO);
    expect(transitionPhase(GamePhase.BOSS_INTRO, GamePhase.BOSS_FIGHT)).toBe(GamePhase.BOSS_FIGHT);
    expect(transitionPhase(GamePhase.BOSS_FIGHT, GamePhase.GAME_OVER)).toBe(GamePhase.GAME_OVER);
    expect(transitionPhase(GamePhase.GAME_OVER, GamePhase.LOBBY)).toBe(GamePhase.LOBBY);
  });

  it('rejects illegal jumps across phases', () => {
    expect(canTransitionPhase(GamePhase.LOBBY, GamePhase.BOSS_FIGHT)).toBe(false);
    expect(() => transitionPhase(GamePhase.LOBBY, GamePhase.BOSS_FIGHT)).toThrow();
    expect(() => transitionPhase(GamePhase.GAME_OVER, GamePhase.PLAYING)).toThrow();
  });

  it('identifies playable phases accurately', () => {
    expect(isPlayablePhase(GamePhase.PLAYING)).toBe(true);
    expect(isPlayablePhase(GamePhase.BOSS_FIGHT)).toBe(true);
    expect(isPlayablePhase(GamePhase.LOBBY)).toBe(false);
    expect(isPlayablePhase(GamePhase.MEETING)).toBe(false);
  });
});
