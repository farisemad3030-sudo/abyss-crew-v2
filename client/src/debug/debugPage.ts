import {
  getEffectiveTask,
  TASK_DEFINITIONS,
  type TaskCategory,
  type TaskDefinition,
} from '@abyss/shared';
import type { SoundManager } from '../audio/soundManager.js';
import { t } from '../i18n/index.js';
import { TaskModalSystem } from '../tasks/taskModal.js';

const CATEGORY_LABELS: Record<'all' | TaskCategory, string> = {
  all: 'الكل (25)',
  engines: 'المحركات (6)',
  water: 'المياه (6)',
  navigation: 'الملاحة (5)',
  deck: 'السطح (5)',
  support: 'الدعم (3)',
};

export function mountDebugPage(root: HTMLElement, sound: SoundManager): void {
  let category: 'all' | TaskCategory = 'all';
  let sabotagedMode = false;
  let lastBanner = 'اختر أي مهمة لتجربتها منفردة (عادي / متخرب / انتهاء الوقت).';
  const results = new Map<string, 'pass' | 'fail' | 'timeout'>();

  root.innerHTML = `
    <div class="debug-shell">
      <header class="debug-header">
        <div>
          <h1 class="brand-title" style="margin:0">🧪 لوحة اختبار المهام الـ25 (/debug)</h1>
          <p class="brand-subtitle" style="margin:4px 0 0">اختبار فوري لجميع القوالب الـ6 والنسخ المتخربة وحالات انتهاء الوقت</p>
        </div>
        <div class="debug-controls">
          <button id="dbg-sab-toggle" type="button" class="btn btn-secondary">الوضع: عادي</button>
          <a href="/" class="btn btn-primary" style="text-decoration:none;display:inline-flex;align-items:center;justify-content:center;">العودة للعبة</a>
        </div>
      </header>

      <div id="dbg-banner" class="debug-banner">${lastBanner}</div>
      <div id="dbg-filters" class="debug-filters"></div>
      <div id="dbg-grid" class="debug-grid"></div>
    </div>
    <div id="dbg-modal-overlay" class="overlay modal-backdrop hidden"></div>
  `;

  const bannerEl = root.querySelector<HTMLElement>('#dbg-banner')!;
  const filtersEl = root.querySelector<HTMLElement>('#dbg-filters')!;
  const gridEl = root.querySelector<HTMLElement>('#dbg-grid')!;
  const sabToggleBtn = root.querySelector<HTMLButtonElement>('#dbg-sab-toggle')!;
  const modalOverlay = root.querySelector<HTMLElement>('#dbg-modal-overlay')!;

  let activeModeKey = '';

  const modal = new TaskModalSystem(modalOverlay, {
    onSubmit: (taskId, success) => {
      const def = TASK_DEFINITIONS.find((d) => d.id === taskId);
      results.set(activeModeKey, success ? 'pass' : 'fail');
      if (success) {
        sound.playTaskSuccess();
        let extra = '';
        if (taskId === 23) extra = ' • 🍲 تفعيل بوست السرعة للجميع 20 ثانية!';
        if (taskId === 25) extra = ' • 🗺️ كشف طوابق التخريب النشطة!';
        lastBanner = `✅ نجحت المهمة #${taskId} (${def?.nameAr ?? ''})${extra}`;
      } else {
        sound.playTaskFail();
        lastBanner = `❌ فشلت المهمة #${taskId} (${def?.nameAr ?? ''})`;
      }
      bannerEl.textContent = lastBanner;
      renderGrid();
    },
    onCancel: (taskId) => {
      lastBanner = `تم إلغاء المهمة #${taskId}.`;
      bannerEl.textContent = lastBanner;
    },
    onTimeout: (taskId) => {
      const def = TASK_DEFINITIONS.find((d) => d.id === taskId);
      results.set(activeModeKey, 'timeout');
      sound.playTaskFail();
      lastBanner = `⏱️ انتهى وقت المهمة #${taskId} (${def?.nameAr ?? ''}) — فشل بالوقت (−${def?.penalty ?? 0}% سلامة)`;
      bannerEl.textContent = lastBanner;
      renderGrid();
    },
    onTickSound: () => sound.playClick(),
  });

  const launchTask = (rawDef: TaskDefinition, forceTimeoutSec?: number) => {
    const eff = getEffectiveTask(rawDef, sabotagedMode);
    const now = Date.now();
    const durationSec = forceTimeoutSec ?? eff.duration;
    activeModeKey = `${rawDef.id}:${sabotagedMode ? 'sab' : 'norm'}`;
    sound.playTaskOpen();
    modal.open(
      {
        taskId: rawDef.id,
        status: 'active',
        isFake: false,
        startedAt: now,
        deadlineAt: now + durationSec * 1000,
      },
      { ...eff, duration: durationSec },
      sabotagedMode
    );
  };

  const renderFilters = () => {
    const keys: Array<'all' | TaskCategory> = ['all', 'engines', 'water', 'navigation', 'deck', 'support'];
    filtersEl.innerHTML = keys
      .map(
        (k) =>
          `<button type="button" class="dbg-chip ${k === category ? 'active' : ''}" data-cat="${k}">${CATEGORY_LABELS[k]}</button>`
      )
      .join('');
    filtersEl.querySelectorAll<HTMLButtonElement>('.dbg-chip').forEach((btn) => {
      btn.addEventListener('click', () => {
        category = (btn.dataset.cat as 'all' | TaskCategory) ?? 'all';
        renderFilters();
        renderGrid();
      });
    });
  };

  const renderGrid = () => {
    const list =
      category === 'all'
        ? TASK_DEFINITIONS
        : TASK_DEFINITIONS.filter((d) => d.category === category);

    gridEl.innerHTML = list
      .map((raw) => {
        const eff = getEffectiveTask(raw, sabotagedMode);
        const key = `${raw.id}:${sabotagedMode ? 'sab' : 'norm'}`;
        const status = results.get(key);
        const statusBadge =
          status === 'pass'
            ? '<span class="dbg-badge pass">✅ نجح</span>'
            : status === 'timeout'
            ? '<span class="dbg-badge timeout">⏱️ فشل بالوقت</span>'
            : status === 'fail'
            ? '<span class="dbg-badge fail">❌ فشل</span>'
            : '';

        const specialTag =
          raw.id === 23
            ? '<span class="dbg-badge special">⚡ سرعة للجميع 20ث</span>'
            : raw.id === 25
            ? '<span class="dbg-badge special">🗺️ يكشف طابق التخريب</span>'
            : '';

        return `
          <div class="dbg-card ${sabotagedMode ? 'sabotaged' : ''}" style="border-top:3px solid ${
            sabotagedMode ? '#ef4444' : raw.accentColor
          }">
            <div class="dbg-card-top">
              <strong>#${raw.id} ${raw.icon} ${raw.nameAr}</strong>
              ${statusBadge}
            </div>
            <div class="dbg-meta">${raw.location} • ${t(`taskModal.templates.${raw.template}`)} • ${eff.duration}ث • +${eff.reward}%</div>
            <div class="dbg-flavor">${eff.flavorAr}</div>
            ${specialTag ? `<div style="margin-bottom:8px">${specialTag}</div>` : ''}
            <div class="dbg-card-actions">
              <button type="button" class="btn btn-primary dbg-run" data-id="${raw.id}">تشغيل</button>
              <button type="button" class="btn btn-danger dbg-timeout" data-id="${raw.id}" style="flex:0 0 auto">⏱️ 3ث</button>
            </div>
          </div>
        `;
      })
      .join('');

    gridEl.querySelectorAll<HTMLButtonElement>('.dbg-run').forEach((btn) => {
      btn.addEventListener('click', () => {
        const def = TASK_DEFINITIONS.find((d) => d.id === Number(btn.dataset.id));
        if (def) launchTask(def);
      });
    });

    gridEl.querySelectorAll<HTMLButtonElement>('.dbg-timeout').forEach((btn) => {
      btn.addEventListener('click', () => {
        const def = TASK_DEFINITIONS.find((d) => d.id === Number(btn.dataset.id));
        if (def) launchTask(def, 3);
      });
    });
  };

  sabToggleBtn.addEventListener('click', () => {
    sabotagedMode = !sabotagedMode;
    sabToggleBtn.textContent = sabotagedMode
      ? 'الوضع: ⚠️ نسخة متخربة (1.5x)'
      : 'الوضع: عادي';
    sabToggleBtn.className = sabotagedMode ? 'btn btn-danger' : 'btn btn-secondary';
    renderGrid();
  });

  renderFilters();
  renderGrid();
}
