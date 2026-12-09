import type {
  MemorySequenceConfig,
  RhythmTapConfig,
  ScrubCleanConfig,
  SliderBalanceConfig,
  TaskConfig,
  TaskTemplateType,
  TimingBarConfig,
  WireConnectConfig,
} from '@abyss/shared';

export interface TemplateContext {
  container: HTMLElement;
  config: TaskConfig;
  onSuccess: () => void;
  onFail: () => void;
  onTickSound: () => void;
}

export type CleanupFn = () => void;

const WIRE_COLORS = [
  { id: 'red', hex: '#ef4444', label: 'أحمر' },
  { id: 'blue', hex: '#3b82f6', label: 'أزرق' },
  { id: 'amber', hex: '#f59e0b', label: 'ذهبي' },
  { id: 'green', hex: '#22c55e', label: 'أخضر' },
  { id: 'purple', hex: '#a855f7', label: 'بنفسجي' },
];

function mountTimingBar(ctx: TemplateContext): CleanupFn {
  const cfg = ctx.config as TimingBarConfig;
  let hits = 0;
  let pos = 0.1;
  let dir = 1;
  let zoneStart = 0.38;
  const zoneW = cfg.zoneWidth;
  let rafId = 0;
  let lastTime = performance.now();
  let done = false;

  ctx.container.innerHTML = `
    <div class="tpl-instruction">اضغط الزر عندما يصل المؤشر داخل المنطقة الخضراء (<span id="tb-hits">0</span>/${cfg.hitsRequired})</div>
    <div class="tb-track">
      <div id="tb-zone" class="tb-zone"></div>
      <div id="tb-needle" class="tb-needle"></div>
    </div>
    <button id="tb-btn" type="button" class="btn btn-primary tpl-big-btn">تثبيت!</button>
  `;

  const zoneEl = ctx.container.querySelector<HTMLElement>('#tb-zone')!;
  const needleEl = ctx.container.querySelector<HTMLElement>('#tb-needle')!;
  const hitsEl = ctx.container.querySelector<HTMLElement>('#tb-hits')!;
  const btnEl = ctx.container.querySelector<HTMLButtonElement>('#tb-btn')!;

  const placeZone = () => {
    zoneStart = 0.12 + Math.random() * (0.76 - zoneW);
    zoneEl.style.left = `${zoneStart * 100}%`;
    zoneEl.style.width = `${zoneW * 100}%`;
  };
  placeZone();

  const loop = (now: number) => {
    if (done) return;
    const dt = Math.min(0.05, (now - lastTime) / 1000);
    lastTime = now;
    pos += dir * cfg.speed * dt;
    if (pos >= 1) {
      pos = 1;
      dir = -1;
    } else if (pos <= 0) {
      pos = 0;
      dir = 1;
    }
    needleEl.style.left = `${pos * 100}%`;
    rafId = requestAnimationFrame(loop);
  };
  rafId = requestAnimationFrame(loop);

  btnEl.addEventListener('pointerdown', () => {
    if (done) return;
    if (pos >= zoneStart && pos <= zoneStart + zoneW) {
      hits += 1;
      ctx.onTickSound();
      hitsEl.textContent = String(hits);
      if (hits >= cfg.hitsRequired) {
        done = true;
        cancelAnimationFrame(rafId);
        ctx.onSuccess();
      } else {
        placeZone();
      }
    } else {
      // Small miss flash & retry
      btnEl.classList.add('shake');
      setTimeout(() => btnEl.classList.remove('shake'), 260);
    }
  });

  return () => {
    done = true;
    cancelAnimationFrame(rafId);
  };
}

function mountMemorySequence(ctx: TemplateContext): CleanupFn {
  const cfg = ctx.config as MemorySequenceConfig;
  const padCount = Math.max(3, Math.min(6, cfg.padCount));
  const sequence: number[] = Array.from({ length: cfg.length }, () =>
    Math.floor(Math.random() * padCount)
  );
  let inputIdx = 0;
  let playingDemo = true;
  const timers: number[] = [];
  let done = false;

  const symbols = ['⚓', '🧭', '⚙️', '🔔', '🔥', '💧'];
  const padsHtml = Array.from({ length: padCount }, (_, i) =>
    `<button type="button" class="mem-pad" data-idx="${i}">${symbols[i % symbols.length]}</button>`
  ).join('');

  ctx.container.innerHTML = `
    <div id="mem-status" class="tpl-instruction">راقب التسلسل جيداً...</div>
    <div class="mem-grid">${padsHtml}</div>
    <button id="mem-replay" type="button" class="btn btn-secondary" style="margin-top:10px;">إعادة العرض</button>
  `;

  const statusEl = ctx.container.querySelector<HTMLElement>('#mem-status')!;
  const pads = Array.from(ctx.container.querySelectorAll<HTMLButtonElement>('.mem-pad'));
  const replayBtn = ctx.container.querySelector<HTMLButtonElement>('#mem-replay')!;

  const playDemo = () => {
    if (done) return;
    timers.forEach((id) => clearTimeout(id));
    timers.length = 0;
    playingDemo = true;
    inputIdx = 0;
    statusEl.textContent = 'راقب التسلسل جيداً...';
    pads.forEach((p) => {
      p.disabled = true;
      p.classList.remove('lit');
    });

    sequence.forEach((padIndex, step) => {
      const t1 = window.setTimeout(() => {
        if (done) return;
        pads[padIndex]?.classList.add('lit');
        ctx.onTickSound();
      }, 350 + step * (cfg.flashMs + 180));
      const t2 = window.setTimeout(() => {
        pads[padIndex]?.classList.remove('lit');
      }, 350 + step * (cfg.flashMs + 180) + cfg.flashMs);
      timers.push(t1, t2);
    });

    const tEnd = window.setTimeout(() => {
      if (done) return;
      playingDemo = false;
      statusEl.textContent = `كرر التسلسل الآن (0/${sequence.length})`;
      pads.forEach((p) => (p.disabled = false));
    }, 400 + sequence.length * (cfg.flashMs + 180));
    timers.push(tEnd);
  };

  pads.forEach((pad) => {
    pad.addEventListener('pointerdown', () => {
      if (done || playingDemo) return;
      const idx = Number(pad.dataset.idx);
      pad.classList.add('lit');
      setTimeout(() => pad.classList.remove('lit'), 180);

      if (idx === sequence[inputIdx]) {
        inputIdx += 1;
        ctx.onTickSound();
        statusEl.textContent = `كرر التسلسل الآن (${inputIdx}/${sequence.length})`;
        if (inputIdx >= sequence.length) {
          done = true;
          ctx.onSuccess();
        }
      } else {
        playingDemo = true;
        pads.forEach((p) => (p.disabled = true));
        statusEl.textContent = 'خطأ! شاهد التسلسل مرة أخرى...';
        const tRetry = window.setTimeout(playDemo, 650);
        timers.push(tRetry);
      }
    });
  });

  replayBtn.addEventListener('click', () => {
    if (!playingDemo && !done) playDemo();
  });

  playDemo();

  return () => {
    done = true;
    timers.forEach((id) => clearTimeout(id));
  };
}

function mountWireConnect(ctx: TemplateContext): CleanupFn {
  const cfg = ctx.config as WireConnectConfig;
  const count = Math.max(3, Math.min(WIRE_COLORS.length, cfg.pairs));
  const leftWires = WIRE_COLORS.slice(0, count);
  const rightWires = [...leftWires].sort(() => Math.random() - 0.5);
  const matched = new Set<string>();
  let selectedLeft: string | null = null;
  let done = false;

  ctx.container.innerHTML = `
    <div class="tpl-instruction">وصّل كل سلك بالطرف المطابق له في اللون (<span id="wc-count">0</span>/${count})</div>
    <div class="wire-board">
      <div class="wire-col" id="wire-left"></div>
      <div class="wire-col" id="wire-right"></div>
    </div>
  `;

  const leftEl = ctx.container.querySelector<HTMLElement>('#wire-left')!;
  const rightEl = ctx.container.querySelector<HTMLElement>('#wire-right')!;
  const countEl = ctx.container.querySelector<HTMLElement>('#wc-count')!;

  const renderCols = () => {
    leftEl.innerHTML = leftWires
      .map(
        (w) => `
      <button type="button" class="wire-node ${selectedLeft === w.id ? 'selected' : ''} ${
        matched.has(w.id) ? 'matched' : ''
      }" data-side="left" data-id="${w.id}" style="--wire-color:${w.hex}" ${
        matched.has(w.id) ? 'disabled' : ''
      }>
        <span class="wire-dot"></span><span>${w.label}</span>
      </button>`
      )
      .join('');

    rightEl.innerHTML = rightWires
      .map(
        (w) => `
      <button type="button" class="wire-node ${
        matched.has(w.id) ? 'matched' : ''
      }" data-side="right" data-id="${w.id}" style="--wire-color:${w.hex}" ${
        matched.has(w.id) ? 'disabled' : ''
      }>
        <span>${w.label}</span><span class="wire-dot"></span>
      </button>`
      )
      .join('');

    leftEl.querySelectorAll<HTMLButtonElement>('.wire-node').forEach((btn) => {
      btn.addEventListener('pointerdown', () => {
        if (done) return;
        selectedLeft = btn.dataset.id ?? null;
        ctx.onTickSound();
        renderCols();
      });
    });

    rightEl.querySelectorAll<HTMLButtonElement>('.wire-node').forEach((btn) => {
      btn.addEventListener('pointerdown', () => {
        if (done || !selectedLeft) return;
        const rightId = btn.dataset.id ?? '';
        if (rightId === selectedLeft) {
          matched.add(rightId);
          selectedLeft = null;
          ctx.onTickSound();
          countEl.textContent = String(matched.size);
          renderCols();
          if (matched.size >= count) {
            done = true;
            ctx.onSuccess();
          }
        } else {
          selectedLeft = null;
          btn.classList.add('shake');
          setTimeout(() => {
            if (!done) renderCols();
          }, 240);
        }
      });
    });
  };

  renderCols();

  return () => {
    done = true;
  };
}

function mountRhythmTap(ctx: TemplateContext): CleanupFn {
  const cfg = ctx.config as RhythmTapConfig;
  let value = 0;
  let lastTime = performance.now();
  let rafId = 0;
  let done = false;

  ctx.container.innerHTML = `
    <div class="tpl-instruction">اضغط بسرعة لملء العداد قبل أن يفرغ!</div>
    <div class="rt-meter"><div id="rt-fill" class="rt-fill"></div></div>
    <button id="rt-btn" type="button" class="btn btn-primary tpl-big-btn">ضخّ / اضغط بسرعة!</button>
  `;

  const fillEl = ctx.container.querySelector<HTMLElement>('#rt-fill')!;
  const btnEl = ctx.container.querySelector<HTMLButtonElement>('#rt-btn')!;

  const loop = (now: number) => {
    if (done) return;
    const dt = Math.min(0.05, (now - lastTime) / 1000);
    lastTime = now;
    value = Math.max(0, value - cfg.drainPerSec * dt);
    const pct = Math.min(100, (value / cfg.targetTaps) * 100);
    fillEl.style.width = `${pct}%`;
    rafId = requestAnimationFrame(loop);
  };
  rafId = requestAnimationFrame(loop);

  btnEl.addEventListener('pointerdown', () => {
    if (done) return;
    value += 1;
    ctx.onTickSound();
    const pct = Math.min(100, (value / cfg.targetTaps) * 100);
    fillEl.style.width = `${pct}%`;
    if (value >= cfg.targetTaps) {
      done = true;
      cancelAnimationFrame(rafId);
      ctx.onSuccess();
    }
  });

  return () => {
    done = true;
    cancelAnimationFrame(rafId);
  };
}

function mountSliderBalance(ctx: TemplateContext): CleanupFn {
  const cfg = ctx.config as SliderBalanceConfig;
  let targetPos = 0.5;
  let targetDir = 1;
  let sliderVal = 0.5;
  let heldSec = 0;
  let lastTime = performance.now();
  let rafId = 0;
  let done = false;

  ctx.container.innerHTML = `
    <div class="tpl-instruction">حافظ على المؤشر داخل النطاق الآمن لمدة ${cfg.holdSeconds.toFixed(1)} ثانية</div>
    <div class="sb-gauge">
      <div id="sb-band" class="sb-band"></div>
      <div id="sb-marker" class="sb-marker"></div>
    </div>
    <input id="sb-range" class="sb-range" type="range" min="0" max="100" value="50" />
    <div class="rt-meter" style="margin-top:10px;"><div id="sb-hold-fill" class="rt-fill"></div></div>
  `;

  const bandEl = ctx.container.querySelector<HTMLElement>('#sb-band')!;
  const markerEl = ctx.container.querySelector<HTMLElement>('#sb-marker')!;
  const rangeEl = ctx.container.querySelector<HTMLInputElement>('#sb-range')!;
  const holdEl = ctx.container.querySelector<HTMLElement>('#sb-hold-fill')!;

  rangeEl.addEventListener('input', () => {
    sliderVal = Number(rangeEl.value) / 100;
  });

  const loop = (now: number) => {
    if (done) return;
    const dt = Math.min(0.05, (now - lastTime) / 1000);
    lastTime = now;

    targetPos += targetDir * cfg.driftSpeed * dt;
    if (targetPos > 0.85) {
      targetPos = 0.85;
      targetDir = -1;
    } else if (targetPos < 0.15) {
      targetPos = 0.15;
      targetDir = 1;
    }

    const halfBand = cfg.bandWidth / 2;
    bandEl.style.left = `${(targetPos - halfBand) * 100}%`;
    bandEl.style.width = `${cfg.bandWidth * 100}%`;
    markerEl.style.left = `${sliderVal * 100}%`;

    const inside = Math.abs(sliderVal - targetPos) <= halfBand;
    bandEl.classList.toggle('active', inside);
    if (inside) {
      heldSec += dt;
    } else {
      heldSec = Math.max(0, heldSec - dt * 0.45);
    }

    const pct = Math.min(100, (heldSec / cfg.holdSeconds) * 100);
    holdEl.style.width = `${pct}%`;

    if (heldSec >= cfg.holdSeconds) {
      done = true;
      cancelAnimationFrame(rafId);
      ctx.onTickSound();
      ctx.onSuccess();
      return;
    }

    rafId = requestAnimationFrame(loop);
  };
  rafId = requestAnimationFrame(loop);

  return () => {
    done = true;
    cancelAnimationFrame(rafId);
  };
}

function mountScrubClean(ctx: TemplateContext): CleanupFn {
  const cfg = ctx.config as ScrubCleanConfig;
  const spots = Array.from({ length: cfg.spots }, (_, i) => ({
    id: i,
    remaining: cfg.scrubHitsPerSpot,
    x: 15 + ((i * 29 + 11) % 70),
    y: 18 + ((i * 37 + 15) % 62),
  }));
  let done = false;

  ctx.container.innerHTML = `
    <div class="tpl-instruction">امسح أو اضغط على كل البقع لتنظيفها (<span id="sc-left">${cfg.spots}</span> متبقي)</div>
    <div id="sc-board" class="scrub-board"></div>
  `;

  const boardEl = ctx.container.querySelector<HTMLElement>('#sc-board')!;
  const leftEl = ctx.container.querySelector<HTMLElement>('#sc-left')!;

  const renderSpots = () => {
    const remainingCount = spots.filter((s) => s.remaining > 0).length;
    leftEl.textContent = String(remainingCount);

    boardEl.innerHTML = spots
      .filter((s) => s.remaining > 0)
      .map((s) => {
        const opacity = 0.45 + (s.remaining / cfg.scrubHitsPerSpot) * 0.55;
        return `<button type="button" class="scrub-spot" data-id="${s.id}" style="left:${s.x}%;top:${s.y}%;opacity:${opacity}">🧽</button>`;
      })
      .join('');

    boardEl.querySelectorAll<HTMLButtonElement>('.scrub-spot').forEach((btn) => {
      const hit = () => {
        if (done) return;
        const id = Number(btn.dataset.id);
        const spot = spots.find((s) => s.id === id);
        if (!spot || spot.remaining <= 0) return;
        spot.remaining -= 1;
        ctx.onTickSound();
        renderSpots();
        if (spots.every((s) => s.remaining <= 0)) {
          done = true;
          ctx.onSuccess();
        }
      };
      btn.addEventListener('pointerdown', hit);
    });
  };

  renderSpots();

  return () => {
    done = true;
  };
}

export function mountTaskTemplate(
  template: TaskTemplateType,
  ctx: TemplateContext
): CleanupFn {
  switch (template) {
    case 'timing_bar':
      return mountTimingBar(ctx);
    case 'memory_sequence':
      return mountMemorySequence(ctx);
    case 'wire_connect':
      return mountWireConnect(ctx);
    case 'rhythm_tap':
      return mountRhythmTap(ctx);
    case 'slider_balance':
      return mountSliderBalance(ctx);
    case 'scrub_clean':
      return mountScrubClean(ctx);
  }
}
