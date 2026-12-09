import type {
  MemorySequenceConfig,
  RhythmTapConfig,
  ScrubCleanConfig,
  SliderBalanceConfig,
  TaskConfig,
  TaskDefinition,
  TaskTemplateType,
  TimingBarConfig,
  WireConnectConfig,
} from './types.js';

function makeSabotagedConfig(template: TaskTemplateType, cfg: TaskConfig): TaskConfig {
  switch (template) {
    case 'timing_bar': {
      const c = cfg as TimingBarConfig;
      return {
        hitsRequired: c.hitsRequired + 2,
        speed: Math.round(c.speed * 1.25 * 100) / 100,
        zoneWidth: Math.max(0.14, Math.round((c.zoneWidth - 0.04) * 100) / 100),
      };
    }
    case 'memory_sequence': {
      const c = cfg as MemorySequenceConfig;
      return {
        length: c.length + 1,
        padCount: Math.min(6, c.padCount + 1),
        flashMs: Math.max(300, c.flashMs - 60),
      };
    }
    case 'wire_connect': {
      const c = cfg as WireConnectConfig;
      return { pairs: Math.min(5, c.pairs + 1) };
    }
    case 'rhythm_tap': {
      const c = cfg as RhythmTapConfig;
      return {
        targetTaps: Math.round(c.targetTaps * 1.4),
        drainPerSec: Math.round(c.drainPerSec * 1.35 * 100) / 100,
      };
    }
    case 'slider_balance': {
      const c = cfg as SliderBalanceConfig;
      return {
        holdSeconds: Math.round((c.holdSeconds + 1.5) * 10) / 10,
        bandWidth: Math.max(0.15, Math.round((c.bandWidth - 0.04) * 100) / 100),
        driftSpeed: Math.round(c.driftSpeed * 1.3 * 100) / 100,
      };
    }
    case 'scrub_clean': {
      const c = cfg as ScrubCleanConfig;
      return {
        spots: c.spots + 2,
        scrubHitsPerSpot: c.scrubHitsPerSpot + 1,
      };
    }
  }
}

type TaskSeed = Omit<TaskDefinition, 'sabotaged'> & { sabotagedFlavorAr: string };

function buildTask(seed: TaskSeed): TaskDefinition {
  const { sabotagedFlavorAr, ...base } = seed;
  return {
    ...base,
    sabotaged: {
      duration: Math.round(base.duration * 1.5),
      config: makeSabotagedConfig(base.template, base.config),
      reward: base.reward + 3,
      penalty: base.penalty + 3,
      flavorAr: sabotagedFlavorAr,
    },
  };
}

export const TASK_DEFINITIONS: readonly TaskDefinition[] = [
  // ===== المحركات (Engines — Deck 2) =====
  buildTask({
    id: 1, key: 'start_generator', nameAr: 'تشغيل المولد', location: 'غرفة المحرك', category: 'engines', deck: 2,
    duration: 30, difficulty: 'easy', template: 'timing_bar', icon: '⚡', accentColor: '#f59e0b',
    flavorAr: 'أعد تشغيل المولد الرئيسي لإمداد السفينة بالطاقة', actionLabelAr: 'أشعل المولد',
    sabotagedFlavorAr: 'تم تخريب المولد! شرارات خطيرة تتطاير من اللوحة',
    config: { hitsRequired: 3, speed: 0.9, zoneWidth: 0.26 }, reward: 6, penalty: 8,
  }),
  buildTask({
    id: 2, key: 'adjust_pressure', nameAr: 'ضبط الضغط', location: 'غرفة المحرك', category: 'engines', deck: 2,
    duration: 35, difficulty: 'medium', template: 'slider_balance', icon: '🔧', accentColor: '#38bdf8',
    flavorAr: 'وازن صمام البخار قبل ارتفاع الضغط الزائد', actionLabelAr: 'وازن الضغط',
    sabotagedFlavorAr: 'الصمام مخرب والضغط على وشك الانفجار!',
    config: { holdSeconds: 3.5, bandWidth: 0.24, driftSpeed: 0.45 }, reward: 7, penalty: 8,
  }),
  buildTask({
    id: 3, key: 'clean_filter', nameAr: 'تنظيف الفلتر', location: 'غرفة المحرك', category: 'engines', deck: 2,
    duration: 28, difficulty: 'easy', template: 'scrub_clean', icon: '🧹', accentColor: '#a855f7',
    flavorAr: 'أزل الشوائب والزيت المتراكم من فلتر المحرك', actionLabelAr: 'نظّف الفلتر',
    sabotagedFlavorAr: 'تم حشو الفلتر بالنفايات لخنق المحرك!',
    config: { spots: 4, scrubHitsPerSpot: 3 }, reward: 5, penalty: 7,
  }),
  buildTask({
    id: 4, key: 'connect_wires', nameAr: 'توصيل الأسلاك', location: 'غرفة المحرك', category: 'engines', deck: 2,
    duration: 35, difficulty: 'medium', template: 'wire_connect', icon: '🔌', accentColor: '#fbbf24',
    flavorAr: 'أعد توصيل كابلات الكهرباء بالألوان الصحيحة', actionLabelAr: 'وصّل الأسلاك',
    sabotagedFlavorAr: 'الأسلاك مقطوعة ومبعثرة بالكامل!',
    config: { pairs: 4 }, reward: 7, penalty: 9,
  }),
  buildTask({
    id: 5, key: 'refuel', nameAr: 'تعبئة الوقود', location: 'غرفة المحرك', category: 'engines', deck: 2,
    duration: 30, difficulty: 'easy', template: 'rhythm_tap', icon: '⛽', accentColor: '#22c55e',
    flavorAr: 'ضخ الوقود بسرعة في خزان المحرك الرئيسي', actionLabelAr: 'ضخ الوقود',
    sabotagedFlavorAr: 'تسريب في خط الوقود! ضخ بأقصى سرعة',
    config: { targetTaps: 16, drainPerSec: 1.6 }, reward: 6, penalty: 7,
  }),
  buildTask({
    id: 6, key: 'cool_engine', nameAr: 'تبريد المحرك', location: 'غرفة المحرك', category: 'engines', deck: 2,
    duration: 40, difficulty: 'hard', template: 'memory_sequence', icon: '❄️', accentColor: '#06b6d4',
    flavorAr: 'فعّل صمامات التبريد بالترتيب الصحيح', actionLabelAr: 'برّد المحرك',
    sabotagedFlavorAr: 'نظام التبريد معطل والمحرك يغلي!',
    config: { length: 4, padCount: 4, flashMs: 420 }, reward: 8, penalty: 10,
  }),

  // ===== المية (Water — Decks 2, 1, 0) =====
  buildTask({
    id: 7, key: 'start_pump', nameAr: 'تشغيل المضخة', location: 'المضخات والتسريبات', category: 'water', deck: 2,
    duration: 32, difficulty: 'medium', template: 'timing_bar', icon: '🚿', accentColor: '#0ea5e9',
    flavorAr: 'شغّل مضخة التصريف لسحب مياه العنبر', actionLabelAr: 'شغّل المضخة',
    sabotagedFlavorAr: 'المضخة متوقفة والمياه ترتفع بسرعة!',
    config: { hitsRequired: 3, speed: 1.05, zoneWidth: 0.22 }, reward: 7, penalty: 9,
  }),
  buildTask({
    id: 8, key: 'fix_leak', nameAr: 'سد التسريب', location: 'المضخات والتسريبات', category: 'water', deck: 2,
    duration: 35, difficulty: 'medium', template: 'rhythm_tap', icon: '🛠️', accentColor: '#3b82f6',
    flavorAr: 'ثبّت الرقعة المعدنية لسد فتحة التسريب', actionLabelAr: 'سد التسريب',
    sabotagedFlavorAr: 'فتحة التسريب متسعة والماء يندفع بقوة!',
    config: { targetTaps: 20, drainPerSec: 2.2 }, reward: 8, penalty: 10,
  }),
  buildTask({
    id: 9, key: 'bail_water', nameAr: 'تفريغ بالجرادل', location: 'المضخات والتسريبات', category: 'water', deck: 2,
    duration: 30, difficulty: 'easy', template: 'scrub_clean', icon: '🪣', accentColor: '#0284c7',
    flavorAr: 'افرغ برك المياه المتجمعة من أرضية العنبر', actionLabelAr: 'افرغ المياه',
    sabotagedFlavorAr: 'المياه تغمر العنبر بالكامل!',
    config: { spots: 5, scrubHitsPerSpot: 2 }, reward: 6, penalty: 7,
  }),
  buildTask({
    id: 10, key: 'seal_door', nameAr: 'ختم الباب', location: 'الورشة والخرائط', category: 'water', deck: 1,
    duration: 30, difficulty: 'medium', template: 'timing_bar', icon: '🚪', accentColor: '#b45309',
    flavorAr: 'أحكم إغلاق الباب المقاوم للماء', actionLabelAr: 'أحكم الباب',
    sabotagedFlavorAr: 'قفل الباب مكسور ويهدد بغمر الطابق!',
    config: { hitsRequired: 3, speed: 1.0, zoneWidth: 0.24 }, reward: 7, penalty: 9,
  }),
  buildTask({
    id: 11, key: 'tie_ropes', nameAr: 'ربط الحبال', location: 'الشراع والمدفع', category: 'water', deck: 0,
    duration: 30, difficulty: 'easy', template: 'wire_connect', icon: '🪢', accentColor: '#d97706',
    flavorAr: 'اربط حبال التثبيت في الحلقات المناسبة', actionLabelAr: 'اربط الحبال',
    sabotagedFlavorAr: 'تم قطع الحبال والعاصفة تعصف بالسطح!',
    config: { pairs: 3 }, reward: 6, penalty: 7,
  }),
  buildTask({
    id: 12, key: 'unload_cargo', nameAr: 'تفريغ الحمولة', location: 'الشراع والمدفع', category: 'water', deck: 0,
    duration: 32, difficulty: 'medium', template: 'rhythm_tap', icon: '📦', accentColor: '#ca8a04',
    flavorAr: 'تخلص من الحمولة الثقيلة لتخفيف وزن السفينة', actionLabelAr: 'فرّغ الحمولة',
    sabotagedFlavorAr: 'الصناديق مقيدة وتثقل السفينة للأسفل!',
    config: { targetTaps: 18, drainPerSec: 2.0 }, reward: 6, penalty: 8,
  }),

  // ===== الملاحة (Navigation — Decks 1 & 0) =====
  buildTask({
    id: 13, key: 'plot_course', nameAr: 'تحديد المسار', location: 'غرفة القيادة', category: 'navigation', deck: 1,
    duration: 38, difficulty: 'medium', template: 'memory_sequence', icon: '🗺️', accentColor: '#10b981',
    flavorAr: 'أدخل إحداثيات الميناء بالترتيب الصحيح', actionLabelAr: 'حدد المسار',
    sabotagedFlavorAr: 'تم مسح المسار والسفينة تتجه نحو الصخور!',
    config: { length: 4, padCount: 4, flashMs: 460 }, reward: 7, penalty: 8,
  }),
  buildTask({
    id: 14, key: 'adjust_compass', nameAr: 'ضبط البوصلة', location: 'غرفة القيادة', category: 'navigation', deck: 1,
    duration: 32, difficulty: 'easy', template: 'slider_balance', icon: '🧭', accentColor: '#14b8a6',
    flavorAr: 'عاير إبرة البوصلة نحو الشمال المغناطيسي', actionLabelAr: 'اضبط البوصلة',
    sabotagedFlavorAr: 'البوصلة مشوشة وتدور بجنون!',
    config: { holdSeconds: 3.0, bandWidth: 0.26, driftSpeed: 0.38 }, reward: 6, penalty: 7,
  }),
  buildTask({
    id: 15, key: 'turn_on_radar', nameAr: 'تشغيل الرادار', location: 'غرفة القيادة', category: 'navigation', deck: 1,
    duration: 36, difficulty: 'medium', template: 'wire_connect', icon: '📡', accentColor: '#22d3ee',
    flavorAr: 'وصّل دوائر الرادار لرصد المخاطر في الأعماق', actionLabelAr: 'شغّل الرادار',
    sabotagedFlavorAr: 'الرادار معطل والظلام يحيط بالسفينة!',
    config: { pairs: 4 }, reward: 7, penalty: 8,
  }),
  buildTask({
    id: 16, key: 'helm_control', nameAr: 'ضبط الدفة', location: 'الدفة وقوارب النجاة', category: 'navigation', deck: 0,
    duration: 36, difficulty: 'medium', template: 'slider_balance', icon: '☸️', accentColor: '#eab308',
    flavorAr: 'أمسك الدفة وثبّت توازن السفينة أمام الأمواج', actionLabelAr: 'ثبّت الدفة',
    sabotagedFlavorAr: 'الدفة مائلة بعنف والأمواج تضرب الجنب!',
    config: { holdSeconds: 3.5, bandWidth: 0.22, driftSpeed: 0.48 }, reward: 7, penalty: 9,
  }),
  buildTask({
    id: 17, key: 'distress_call', nameAr: 'نداء استغاثة', location: 'غرفة القيادة', category: 'navigation', deck: 1,
    duration: 42, difficulty: 'hard', template: 'memory_sequence', icon: '📻', accentColor: '#f43f5e',
    flavorAr: 'أرسل إشارة الاستغاثة اللاسلكية SOS بدقة', actionLabelAr: 'أرسل النداء',
    sabotagedFlavorAr: 'جهاز اللاسلكي مشوش! أعد برمجة التردد',
    config: { length: 5, padCount: 4, flashMs: 400 }, reward: 8, penalty: 9,
  }),

  // ===== السطح (Deck — Deck 0) =====
  buildTask({
    id: 18, key: 'lifeboat', nameAr: 'قارب النجاة', location: 'الدفة وقوارب النجاة', category: 'deck', deck: 0,
    duration: 35, difficulty: 'medium', template: 'wire_connect', icon: '🚣', accentColor: '#fb923c',
    flavorAr: 'جهّز بكرات وحبال قارب النجاة للطوارئ', actionLabelAr: 'جهّز القارب',
    sabotagedFlavorAr: 'بكرات قارب النجاة مفكوكة بالكامل!',
    config: { pairs: 4 }, reward: 7, penalty: 8,
  }),
  buildTask({
    id: 19, key: 'extinguish_fire', nameAr: 'إطفاء حريق', location: 'الدفة وقوارب النجاة', category: 'deck', deck: 0,
    duration: 26, difficulty: 'medium', template: 'scrub_clean', icon: '🔥', accentColor: '#ef4444',
    flavorAr: 'أطفئ ألسنة اللهب المشتعلة على السطح', actionLabelAr: 'أطفئ النار',
    sabotagedFlavorAr: 'الحريق يتمدد بسرعة نحو الأخشاب!',
    config: { spots: 5, scrubHitsPerSpot: 3 }, reward: 8, penalty: 10,
  }),
  buildTask({
    id: 20, key: 'life_vests', nameAr: 'سترات النجاة', location: 'الدفة وقوارب النجاة', category: 'deck', deck: 0,
    duration: 28, difficulty: 'easy', template: 'memory_sequence', icon: '🦺', accentColor: '#f97316',
    flavorAr: 'تحقق من جاهزية سترات النجاة بالترتيب', actionLabelAr: 'افحص السترات',
    sabotagedFlavorAr: 'خزانة السترات مقفلة بكود مشوش!',
    config: { length: 3, padCount: 4, flashMs: 480 }, reward: 5, penalty: 6,
  }),
  buildTask({
    id: 21, key: 'secure_sail', nameAr: 'تثبيت الشراع', location: 'الشراع والمدفع', category: 'deck', deck: 0,
    duration: 34, difficulty: 'medium', template: 'timing_bar', icon: '⛵', accentColor: '#e2e8f0',
    flavorAr: 'ثبّت الشراع مع هبّات الرياح في التوقيت المثالي', actionLabelAr: 'ثبّت الشراع',
    sabotagedFlavorAr: 'الشراع يتمزق بفعل العاصفة!',
    config: { hitsRequired: 3, speed: 1.1, zoneWidth: 0.22 }, reward: 7, penalty: 8,
  }),
  buildTask({
    id: 22, key: 'secure_cannon', nameAr: 'تثبيت المدفع', location: 'الشراع والمدفع', category: 'deck', deck: 0,
    duration: 38, difficulty: 'hard', template: 'slider_balance', icon: '💣', accentColor: '#94a3b8',
    flavorAr: 'أحكم تثبيت المدفع الثقيل قبل أن ينزلق', actionLabelAr: 'ثبّت المدفع',
    sabotagedFlavorAr: 'المدفع فكّ قيوده ويحطم السطح!',
    config: { holdSeconds: 4.0, bandWidth: 0.2, driftSpeed: 0.55 }, reward: 8, penalty: 9,
  }),

  // ===== الدعم (Support — Deck 1) =====
  buildTask({
    id: 23, key: 'cook_meal', nameAr: 'طبخ وجبة', location: 'المطبخ', category: 'support', deck: 1,
    duration: 28, difficulty: 'easy', template: 'timing_bar', icon: '🍲', accentColor: '#fb7185',
    flavorAr: 'جهّز وجبة ساخنة تعيد طاقة وسرعة الجميع لمدة 20 ثانية!', actionLabelAr: 'اطبخ الوجبة',
    sabotagedFlavorAr: 'الموقد مخرب والطعام يوشك أن يحترق!',
    config: { hitsRequired: 2, speed: 0.85, zoneWidth: 0.28 }, reward: 5, penalty: 6,
  }),
  buildTask({
    id: 24, key: 'repair_wood', nameAr: 'ترميم الأخشاب', location: 'الورشة والخرائط', category: 'support', deck: 1,
    duration: 34, difficulty: 'medium', template: 'rhythm_tap', icon: '🪵', accentColor: '#a16207',
    flavorAr: 'اطرق المسامير لترميم ألواح السفينة المتصدعة', actionLabelAr: 'رمّم الخشب',
    sabotagedFlavorAr: 'الألواح محطمة وتحتاج إصلاحاً مضاعفاً!',
    config: { targetTaps: 18, drainPerSec: 1.8 }, reward: 7, penalty: 8,
  }),
  buildTask({
    id: 25, key: 'check_maps', nameAr: 'فحص الخرائط', location: 'الورشة والخرائط', category: 'support', deck: 1,
    duration: 30, difficulty: 'easy', template: 'scrub_clean', icon: '🔎', accentColor: '#6366f1',
    flavorAr: 'امسح الغبار عن الخرائط لكشف أي طابق فيه تخريب!', actionLabelAr: 'افحص الخرائط',
    sabotagedFlavorAr: 'الخرائط مغطاة بالحبر لإخفاء آثار التخريب!',
    config: { spots: 4, scrubHitsPerSpot: 2 }, reward: 6, penalty: 7,
  }),
] as const;

const TASK_MAP = new Map<number, TaskDefinition>(
  TASK_DEFINITIONS.map((def) => [def.id, def])
);

export function getTaskDefinition(taskId: number): TaskDefinition | undefined {
  return TASK_MAP.get(taskId);
}

export function getEffectiveTask(
  def: TaskDefinition,
  isSabotaged: boolean
): TaskDefinition {
  if (!isSabotaged) return def;
  return {
    ...def,
    duration: def.sabotaged.duration,
    config: def.sabotaged.config,
    reward: def.sabotaged.reward,
    penalty: def.sabotaged.penalty,
    flavorAr: def.sabotaged.flavorAr,
  };
}

export function computeFloodLevel(integrity: number): number {
  const clamped = Math.max(0, Math.min(100, integrity));
  const ratio = (100 - clamped) / 100;
  return Math.round((0.06 + ratio * 0.86) * 1000) / 1000;
}
