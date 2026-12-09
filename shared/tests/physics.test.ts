import { describe, it, expect } from 'vitest';
import {
  PLAYER_WIDTH,
  SHIP_MAP,
  stepPlayerPhysics,
  type PhysicsBody,
} from '../src/index.js';

function makeBody(overrides: Partial<PhysicsBody> = {}): PhysicsBody {
  return {
    x: 1100,
    y: SHIP_MAP.deckFloors[1],
    vx: 0,
    vy: 0,
    facing: 'right',
    deck: 1,
    onLadder: false,
    nearTaskId: null,
    ...overrides,
  };
}

describe('Shared Ship Physics', () => {
  it('clamps horizontal movement to ship hull walls', () => {
    let body = makeBody({ x: SHIP_MAP.walkableMinX + 20 });
    for (let i = 0; i < 30; i++) {
      body = stepPlayerPhysics(body, { moveX: -1, moveY: 0 }, 0.05);
    }
    expect(body.x).toBeGreaterThanOrEqual(SHIP_MAP.walkableMinX + PLAYER_WIDTH / 2);

    body = makeBody({ x: SHIP_MAP.walkableMaxX - 20 });
    for (let i = 0; i < 30; i++) {
      body = stepPlayerPhysics(body, { moveX: 1, moveY: 0 }, 0.05);
    }
    expect(body.x).toBeLessThanOrEqual(SHIP_MAP.walkableMaxX - PLAYER_WIDTH / 2);
  });

  it('snaps to ladder center and climbs from middle deck to upper deck', () => {
    // Center ladder is at x = 1200, topY = 320, bottomY = 920
    let body = makeBody({ x: 1212, y: SHIP_MAP.deckFloors[1] });
    body = stepPlayerPhysics(body, { moveX: 0, moveY: -1 }, 0.05);
    expect(body.onLadder).toBe(true);
    expect(Math.abs(body.x - 1200)).toBeLessThan(1);

    for (let i = 0; i < 50; i++) {
      body = stepPlayerPhysics(body, { moveX: 0, moveY: -1 }, 0.05);
    }
    expect(body.y).toBe(SHIP_MAP.deckFloors[0]);
    expect(body.deck).toBe(0);
  });

  it('slows movement when submerged in flood water', () => {
    const dryBody = stepPlayerPhysics(
      makeBody({ x: 1000, y: SHIP_MAP.deckFloors[2], deck: 2 }),
      { moveX: 1, moveY: 0 },
      0.05,
      0
    );
    const wetBody = stepPlayerPhysics(
      makeBody({ x: 1000, y: SHIP_MAP.deckFloors[2], deck: 2 }),
      { moveX: 1, moveY: 0 },
      0.05,
      0.5
    );
    expect(wetBody.vx).toBeLessThan(dryBody.vx);
  });

  it('does not fall through middle-deck center ladder hatch when walking across', () => {
    let body = makeBody({ x: 1150, y: SHIP_MAP.deckFloors[1], deck: 1 });
    for (let i = 0; i < 20; i++) {
      body = stepPlayerPhysics(body, { moveX: 1, moveY: 0 }, 0.05);
    }
    expect(body.x).toBeGreaterThan(1235);
    expect(body.y).toBe(SHIP_MAP.deckFloors[1]);
    expect(body.deck).toBe(1);
  });

  it('detects nearest task spot on the same deck', () => {
    const spot = SHIP_MAP.task_spots[0]!;
    const body = stepPlayerPhysics(
      makeBody({ x: spot.x + 10, y: spot.y, deck: spot.deck }),
      { moveX: 0, moveY: 0 },
      0.05
    );
    expect(body.nearTaskId).toBe(spot.id);
  });
});
