import {
  getTaskDefinition,
  SPEED_BOOST_DURATION_MS,
  type DeckIndex,
  type RoomState,
} from '@abyss/shared';

const DECK_NAMES_AR: Record<DeckIndex, string> = {
  0: 'السطح العلوي',
  1: 'الطابق الأوسط',
  2: 'العنبر',
};

export interface SpecialTaskEffectResult {
  notice?: { type: 'info' | 'warn'; message: string };
  broadcastAll?: boolean;
  revealedDecks?: DeckIndex[];
  speedBoostApplied?: boolean;
}

/**
 * Special task hooks:
 * - Task #23 (طبخ وجبة): restores everyone's energy — boosts movement speed for 20s.
 * - Task #25 (فحص الخرائط): reveals which deck(s) currently have sabotaged tasks.
 */
export function applySpecialTaskEffect(
  taskId: number,
  state: RoomState,
  now = Date.now()
): SpecialTaskEffectResult {
  if (taskId === 23) {
    state.speedBoostEndsAt = now + SPEED_BOOST_DURATION_MS;
    return {
      speedBoostApplied: true,
      broadcastAll: true,
      notice: {
        type: 'info',
        message: '🍲 تم طبخ الوجبة! طاقة وسرعة الجميع زادت لمدة 20 ثانية!',
      },
    };
  }

  if (taskId === 25) {
    const decks = new Set<DeckIndex>();
    for (const sabId of state.sabotagedTaskIds) {
      const def = getTaskDefinition(sabId);
      if (def) decks.add(def.deck);
    }
    const revealedDecks = Array.from(decks).sort();
    if (revealedDecks.length === 0) {
      return {
        revealedDecks: [],
        broadcastAll: false,
        notice: {
          type: 'info',
          message: '🗺️ فحص الخرائط: لا يوجد أي تخريب نشط في الطوابق حالياً.',
        },
      };
    }
    const names = revealedDecks.map((d) => DECK_NAMES_AR[d]).join('، ');
    return {
      revealedDecks,
      broadcastAll: false,
      notice: {
        type: 'warn',
        message: `🗺️ الخرائط تكشف تخريباً في: ${names}!`,
      },
    };
  }

  return {};
}
