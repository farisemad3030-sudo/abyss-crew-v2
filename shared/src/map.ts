import type { DeckIndex } from './types.js';

export interface Rect {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
  kind: 'hull' | 'deck' | 'bulkhead';
}

export interface Ladder {
  id: string;
  x: number; // center x
  width: number;
  topY: number; // upper floor feet y
  bottomY: number; // lower floor feet y
}

export interface TaskSpot {
  id: number;
  key: string;
  nameAr: string;
  deck: DeckIndex;
  x: number;
  y: number; // floor feet y
  interactRadius: number;
}

export interface Vent {
  id: string;
  deck: DeckIndex;
  x: number;
  y: number;
  targetVentId: string;
}

export interface FloodZone {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface RoomLabel {
  nameAr: string;
  deck: DeckIndex;
  x: number;
  y: number;
}

export interface ShipMap {
  width: number;
  height: number;
  deckFloors: readonly [number, number, number]; // [upper, middle, hold]
  deckHeight: number;
  slabThickness: number;
  walkableMinX: number;
  walkableMaxX: number;
  walls: Rect[];
  ladders: Ladder[];
  task_spots: TaskSpot[];
  vents: Vent[];
  flood_zone: FloodZone;
  spawns: Array<{ x: number; y: number; deck: DeckIndex }>;
  rooms: RoomLabel[];
}

const DECK_FLOORS = [320, 620, 920] as const;
const SLAB_THICKNESS = 24;
const WALK_MIN_X = 180;
const WALK_MAX_X = 2220;
const HATCH_HALF_W = 34;

function buildDeckSlab(
  deckId: string,
  y: number,
  hatchCenters: number[]
): Rect[] {
  const sorted = [...hatchCenters].sort((a, b) => a - b);
  const rects: Rect[] = [];
  let cursor = WALK_MIN_X;

  sorted.forEach((cx, idx) => {
    const leftEdge = cx - HATCH_HALF_W;
    if (leftEdge > cursor) {
      rects.push({
        id: `${deckId}-seg-${idx}`,
        x: cursor,
        y,
        w: leftEdge - cursor,
        h: SLAB_THICKNESS,
        kind: 'deck',
      });
    }
    cursor = cx + HATCH_HALF_W;
  });

  if (cursor < WALK_MAX_X) {
    rects.push({
      id: `${deckId}-seg-end`,
      x: cursor,
      y,
      w: WALK_MAX_X - cursor,
      h: SLAB_THICKNESS,
      kind: 'deck',
    });
  }

  return rects;
}

export const SHIP_MAP: ShipMap = {
  width: 2400,
  height: 1060,
  deckFloors: DECK_FLOORS,
  deckHeight: 300,
  slabThickness: SLAB_THICKNESS,
  walkableMinX: WALK_MIN_X,
  walkableMaxX: WALK_MAX_X,
  walls: [
    // Left and right ship hull walls
    { id: 'hull-left', x: 120, y: 60, w: 60, h: 908, kind: 'hull' },
    { id: 'hull-right', x: 2220, y: 60, w: 60, h: 908, kind: 'hull' },
    // Bottom keel floor (Hold floor)
    { id: 'keel-floor', x: 120, y: DECK_FLOORS[2], w: 2160, h: 48, kind: 'hull' },
    // Upper Deck floor slab (with hatches for ladders at 420, 1200, 1960)
    ...buildDeckSlab('deck-0', DECK_FLOORS[0], [420, 1200, 1960]),
    // Middle Deck floor slab (with hatches for ladders at 640, 1200, 1760)
    ...buildDeckSlab('deck-1', DECK_FLOORS[1], [640, 1200, 1760]),
  ],
  ladders: [
    { id: 'ladder-left-upper', x: 420, width: 56, topY: DECK_FLOORS[0], bottomY: DECK_FLOORS[1] },
    { id: 'ladder-center-full', x: 1200, width: 56, topY: DECK_FLOORS[0], bottomY: DECK_FLOORS[2] },
    { id: 'ladder-right-upper', x: 1960, width: 56, topY: DECK_FLOORS[0], bottomY: DECK_FLOORS[1] },
    { id: 'ladder-left-lower', x: 640, width: 56, topY: DECK_FLOORS[1], bottomY: DECK_FLOORS[2] },
    { id: 'ladder-right-lower', x: 1760, width: 56, topY: DECK_FLOORS[1], bottomY: DECK_FLOORS[2] },
  ],
  task_spots: [
    // Hold (Deck 2)
    { id: 1, key: 'start_generator', nameAr: 'تشغيل المولد', deck: 2, x: 260, y: DECK_FLOORS[2], interactRadius: 72 },
    { id: 2, key: 'adjust_pressure', nameAr: 'ضبط الضغط', deck: 2, x: 480, y: DECK_FLOORS[2], interactRadius: 72 },
    { id: 3, key: 'clean_filter', nameAr: 'تنظيف الفلتر', deck: 2, x: 760, y: DECK_FLOORS[2], interactRadius: 72 },
    { id: 4, key: 'connect_wires', nameAr: 'توصيل الأسلاك', deck: 2, x: 960, y: DECK_FLOORS[2], interactRadius: 72 },
    { id: 5, key: 'refuel', nameAr: 'تعبئة الوقود', deck: 2, x: 1340, y: DECK_FLOORS[2], interactRadius: 72 },
    { id: 6, key: 'cool_engine', nameAr: 'تبريد المحرك', deck: 2, x: 1550, y: DECK_FLOORS[2], interactRadius: 72 },
    { id: 7, key: 'start_pump', nameAr: 'تشغيل المضخة', deck: 2, x: 1890, y: DECK_FLOORS[2], interactRadius: 72 },
    { id: 8, key: 'fix_leak', nameAr: 'سد التسريب', deck: 2, x: 2040, y: DECK_FLOORS[2], interactRadius: 72 },
    { id: 9, key: 'bail_water', nameAr: 'تفريغ بالجرادل', deck: 2, x: 2150, y: DECK_FLOORS[2], interactRadius: 72 },
    // Middle Deck (Deck 1)
    { id: 13, key: 'plot_course', nameAr: 'تحديد المسار', deck: 1, x: 280, y: DECK_FLOORS[1], interactRadius: 72 },
    { id: 14, key: 'adjust_compass', nameAr: 'ضبط البوصلة', deck: 1, x: 520, y: DECK_FLOORS[1], interactRadius: 72 },
    { id: 15, key: 'turn_on_radar', nameAr: 'تشغيل الرادار', deck: 1, x: 780, y: DECK_FLOORS[1], interactRadius: 72 },
    { id: 17, key: 'distress_call', nameAr: 'نداء استغاثة', deck: 1, x: 1020, y: DECK_FLOORS[1], interactRadius: 72 },
    { id: 23, key: 'cook_meal', nameAr: 'طبخ وجبة', deck: 1, x: 1360, y: DECK_FLOORS[1], interactRadius: 72 },
    { id: 24, key: 'repair_wood', nameAr: 'ترميم الأخشاب', deck: 1, x: 1580, y: DECK_FLOORS[1], interactRadius: 72 },
    { id: 25, key: 'check_maps', nameAr: 'فحص الخرائط', deck: 1, x: 1860, y: DECK_FLOORS[1], interactRadius: 72 },
    { id: 10, key: 'seal_door', nameAr: 'ختم الباب', deck: 1, x: 2100, y: DECK_FLOORS[1], interactRadius: 72 },
    // Upper Deck (Deck 0)
    { id: 16, key: 'helm_control', nameAr: 'ضبط الدفة', deck: 0, x: 280, y: DECK_FLOORS[0], interactRadius: 72 },
    { id: 18, key: 'lifeboat', nameAr: 'قارب النجاة', deck: 0, x: 560, y: DECK_FLOORS[0], interactRadius: 72 },
    { id: 19, key: 'extinguish_fire', nameAr: 'إطفاء حريق', deck: 0, x: 800, y: DECK_FLOORS[0], interactRadius: 72 },
    { id: 20, key: 'life_vests', nameAr: 'سترات النجاة', deck: 0, x: 1040, y: DECK_FLOORS[0], interactRadius: 72 },
    { id: 21, key: 'secure_sail', nameAr: 'تثبيت الشراع', deck: 0, x: 1360, y: DECK_FLOORS[0], interactRadius: 72 },
    { id: 22, key: 'secure_cannon', nameAr: 'تثبيت المدفع', deck: 0, x: 1590, y: DECK_FLOORS[0], interactRadius: 72 },
    { id: 11, key: 'tie_ropes', nameAr: 'ربط الحبال', deck: 0, x: 1820, y: DECK_FLOORS[0], interactRadius: 72 },
    { id: 12, key: 'unload_cargo', nameAr: 'تفريغ الحمولة', deck: 0, x: 2110, y: DECK_FLOORS[0], interactRadius: 72 },
  ],
  vents: [
    { id: 'vent-hold-left', deck: 2, x: 350, y: DECK_FLOORS[2] - 28, targetVentId: 'vent-mid-left' },
    { id: 'vent-mid-left', deck: 1, x: 350, y: DECK_FLOORS[1] - 28, targetVentId: 'vent-hold-left' },
    { id: 'vent-mid-right', deck: 1, x: 2040, y: DECK_FLOORS[1] - 28, targetVentId: 'vent-upper-right' },
    { id: 'vent-upper-right', deck: 0, x: 2040, y: DECK_FLOORS[0] - 28, targetVentId: 'vent-mid-right' },
  ],
  flood_zone: {
    x: WALK_MIN_X,
    y: DECK_FLOORS[1] + SLAB_THICKNESS,
    w: WALK_MAX_X - WALK_MIN_X,
    h: DECK_FLOORS[2] - (DECK_FLOORS[1] + SLAB_THICKNESS),
  },
  spawns: [
    { x: 1080, y: DECK_FLOORS[1], deck: 1 },
    { x: 1140, y: DECK_FLOORS[1], deck: 1 },
    { x: 1260, y: DECK_FLOORS[1], deck: 1 },
    { x: 1320, y: DECK_FLOORS[1], deck: 1 },
    { x: 1120, y: DECK_FLOORS[0], deck: 0 },
    { x: 1280, y: DECK_FLOORS[0], deck: 0 },
  ],
  rooms: [
    { nameAr: 'الدفة وقوارب النجاة', deck: 0, x: 460, y: 130 },
    { nameAr: 'الشراع والمدفع', deck: 0, x: 1460, y: 130 },
    { nameAr: 'غرفة القيادة', deck: 1, x: 540, y: 405 },
    { nameAr: 'المطبخ', deck: 1, x: 1360, y: 405 },
    { nameAr: 'الورشة والخرائط', deck: 1, x: 1860, y: 405 },
    { nameAr: 'غرفة المحرك', deck: 2, x: 640, y: 705 },
    { nameAr: 'المضخات والتسريبات', deck: 2, x: 1860, y: 705 },
  ],
};

export function getDeckForY(y: number, map: ShipMap = SHIP_MAP): DeckIndex {
  if (y <= map.deckFloors[0] + 40) return 0;
  if (y <= map.deckFloors[1] + 40) return 1;
  return 2;
}
