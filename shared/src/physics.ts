import { getDeckForY, SHIP_MAP, type Ladder, type Rect, type ShipMap } from './map.js';
import type { DeckIndex, InputState } from './types.js';

export const PLAYER_WIDTH = 34;
export const PLAYER_HEIGHT = 54;
export const WALK_SPEED = 240; // px/s
export const CLIMB_SPEED = 185; // px/s
export const GRAVITY = 960; // px/s^2
export const MAX_FALL_SPEED = 520;
export const LADDER_GRAB_RADIUS = 30;
export const FLOOD_SLOW_FACTOR = 0.62;

export interface PhysicsBody {
  x: number; // bottom-center
  y: number; // feet y
  vx: number;
  vy: number;
  facing: 'left' | 'right';
  deck: DeckIndex;
  onLadder: boolean;
  nearTaskId: number | null;
}

export function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

export function bodyToRect(x: number, y: number): { left: number; right: number; top: number; bottom: number } {
  const halfW = PLAYER_WIDTH / 2;
  return {
    left: x - halfW,
    right: x + halfW,
    top: y - PLAYER_HEIGHT,
    bottom: y,
  };
}

export function rectsOverlap(
  a: { left: number; right: number; top: number; bottom: number },
  b: Rect
): boolean {
  return a.left < b.x + b.w && a.right > b.x && a.top < b.y + b.h && a.bottom > b.y;
}

export function findNearbyLadder(
  x: number,
  y: number,
  moveY: number,
  map: ShipMap = SHIP_MAP
): Ladder | null {
  for (const ladder of map.ladders) {
    const withinX = Math.abs(x - ladder.x) <= LADDER_GRAB_RADIUS;
    if (!withinX) continue;
    // Allow grabbing if within vertical span, or at topY pressing down, or at bottomY pressing up
    const withinY = y >= ladder.topY - 6 && y <= ladder.bottomY + 6;
    if (!withinY) continue;
    if (moveY > 0.15 && y >= ladder.bottomY - 2) continue;
    if (moveY < -0.15 && y <= ladder.topY + 2) continue;
    return ladder;
  }
  return null;
}

export function findNearestTaskId(
  x: number,
  y: number,
  deck: DeckIndex,
  map: ShipMap = SHIP_MAP
): number | null {
  let closestId: number | null = null;
  let closestDist = Infinity;

  for (const spot of map.task_spots) {
    if (spot.deck !== deck) continue;
    const dx = spot.x - x;
    const dy = spot.y - y;
    const dist = Math.hypot(dx, dy);
    if (dist <= spot.interactRadius && dist < closestDist) {
      closestDist = dist;
      closestId = spot.id;
    }
  }
  return closestId;
}

export function isSubmerged(y: number, floodLevel: number, map: ShipMap = SHIP_MAP): boolean {
  if (floodLevel <= 0.01) return false;
  const maxWaterY = map.deckFloors[2];
  const minWaterY = map.deckFloors[0];
  const waterSurfaceY = maxWaterY - clamp(floodLevel, 0, 1) * (maxWaterY - minWaterY);
  return y > waterSurfaceY + 12;
}

export function stepPlayerPhysics(
  body: PhysicsBody,
  input: Pick<InputState, 'moveX' | 'moveY'>,
  dt: number,
  floodLevel = 0,
  map: ShipMap = SHIP_MAP,
  speedMultiplier = 1
): PhysicsBody {
  const safeDt = Number.isFinite(dt) ? clamp(dt, 0, 0.1) : 0;
  const moveX = clamp(Number.isFinite(input.moveX) ? input.moveX : 0, -1, 1);
  const moveY = clamp(Number.isFinite(input.moveY) ? input.moveY : 0, -1, 1);
  const submerged = isSubmerged(body.y, floodLevel, map);
  const boost = Number.isFinite(speedMultiplier) ? clamp(speedMultiplier, 0.4, 2) : 1;
  const speedScale = (submerged ? FLOOD_SLOW_FACTOR : 1) * boost;

  let x = body.x;
  let y = body.y;
  let vx = body.vx;
  let vy = body.vy;
  let facing = body.facing;
  let onLadder = body.onLadder;

  if (moveX < -0.05) facing = 'left';
  else if (moveX > 0.05) facing = 'right';

  // Check ladder grab / release
  const nearbyLadder = findNearbyLadder(x, y, moveY, map);

  if (!onLadder && Math.abs(moveY) > 0.2 && nearbyLadder) {
    onLadder = true;
    // Snap toward ladder center
    x = nearbyLadder.x;
    vx = 0;
    vy = 0;
  }

  if (onLadder) {
    const activeLadder = map.ladders.find(
      (l) => Math.abs(x - l.x) <= LADDER_GRAB_RADIUS + 8 && y >= l.topY - 8 && y <= l.bottomY + 8
    );

    if (!activeLadder) {
      onLadder = false;
      vy = 0;
    } else {
      // Smooth snap to ladder center while climbing
      x += (activeLadder.x - x) * Math.min(1, safeDt * 18);
      vy = moveY * CLIMB_SPEED * speedScale;
      y = clamp(y + vy * safeDt, activeLadder.topY, activeLadder.bottomY);
      vx = 0;

      // Step off onto a deck floor if moving horizontally near any floor level
      const nearFloor = map.deckFloors.find((fy) => Math.abs(y - fy) <= 10);
      if (nearFloor !== undefined && Math.abs(moveX) > 0.25) {
        y = nearFloor;
        vy = 0;
        onLadder = false;
      } else if (
        (y <= activeLadder.topY + 1 && moveY < -0.1) ||
        (y >= activeLadder.bottomY - 1 && moveY > 0.1)
      ) {
        // Reached end of ladder
        vy = 0;
        onLadder = false;
      }
    }
  }

  if (!onLadder) {
    // Horizontal movement + AABB hull/wall resolution
    vx = moveX * WALK_SPEED * speedScale;
    let nextX = x + vx * safeDt;
    const halfW = PLAYER_WIDTH / 2;
    nextX = clamp(nextX, map.walkableMinX + halfW, map.walkableMaxX - halfW);

    for (const wall of map.walls) {
      if (wall.kind === 'deck') continue;
      const hBox = bodyToRect(nextX, y - 2);
      if (rectsOverlap(hBox, wall)) {
        if (vx > 0) nextX = wall.x - halfW;
        else if (vx < 0) nextX = wall.x + wall.w + halfW;
        vx = 0;
      }
    }
    x = nextX;

    // Vertical gravity + deck floor landing
    vy = clamp(vy + GRAVITY * safeDt, -MAX_FALL_SPEED, MAX_FALL_SPEED);
    const prevY = y;
    let nextY = y + vy * safeDt;

    // Collide with deck slabs & keel floor when falling downward
    if (vy >= 0) {
      for (const wall of map.walls) {
        if (wall.kind === 'hull' && wall.id !== 'keel-floor') continue;
        const withinHorizontal = x + halfW > wall.x + 2 && x - halfW < wall.x + wall.w - 2;
        if (!withinHorizontal) continue;
        if (prevY <= wall.y + 4 && nextY >= wall.y) {
          nextY = wall.y;
          vy = 0;
          break;
        }
      }

      // One-way hatch support at any deck floor crossed by a ladder (unless pressing down to climb)
      if (vy > 0 && moveY <= 0.2) {
        for (const ladder of map.ladders) {
          if (Math.abs(x - ladder.x) <= ladder.width / 2 + halfW) {
            for (const floorY of map.deckFloors) {
              if (floorY >= ladder.topY && floorY < ladder.bottomY) {
                if (prevY <= floorY + 4 && nextY >= floorY) {
                  nextY = floorY;
                  vy = 0;
                  break;
                }
              }
            }
          }
          if (vy === 0) break;
        }
      }
    }

    // Clamp to keel floor safety net
    if (nextY > map.deckFloors[2]) {
      nextY = map.deckFloors[2];
      vy = 0;
    }

    y = nextY;
  }

  const deck = getDeckForY(y, map);
  const nearTaskId = findNearestTaskId(x, y, deck, map);

  return {
    x: Math.round(x * 100) / 100,
    y: Math.round(y * 100) / 100,
    vx: Math.round(vx * 100) / 100,
    vy: Math.round(vy * 100) / 100,
    facing,
    deck,
    onLadder,
    nearTaskId,
  };
}
