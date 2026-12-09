import type { AssignedTask, TaskDefinition } from '@abyss/shared';
import { t } from '../i18n/index.js';
import { mountTaskTemplate, type CleanupFn } from './templates.js';

export interface TaskModalCallbacks {
  onSubmit: (taskId: number, success: boolean) => void;
  onCancel: (taskId: number) => void;
  onTimeout?: (taskId: number) => void;
  onTickSound: () => void;
}

export class TaskModalSystem {
  private container: HTMLElement;
  private callbacks: TaskModalCallbacks;
  private activeTaskId: number | null = null;
  private cleanupTemplate: CleanupFn | null = null;
  private timerInterval: number | null = null;

  constructor(container: HTMLElement, callbacks: TaskModalCallbacks) {
    this.container = container;
    this.callbacks = callbacks;
  }

  isOpen(): boolean {
    return this.activeTaskId !== null;
  }

  getActiveTaskId(): number | null {
    return this.activeTaskId;
  }

  open(task: AssignedTask, def: TaskDefinition, isSabotaged = false): void {
    this.closeInternal();
    const taskId = task.taskId;
    this.activeTaskId = taskId;
    this.container.classList.remove('hidden');

    const fakeTag = task.isFake
      ? `<span class="player-tag" style="background:rgba(239,68,68,0.2);color:#fca5a5;">${t('hud.fakeTasksTitle')}</span>`
      : '';
    const sabTag = isSabotaged
      ? `<span class="player-tag" style="background:rgba(239,68,68,0.28);color:#fecaca;">⚠️ نسخة متخربة (1.5x)</span>`
      : '';

    this.container.innerHTML = `
      <div class="task-modal-card ${isSabotaged ? 'sabotaged' : ''}" style="border-color:${
        isSabotaged ? '#ef4444' : def.accentColor
      }">
        <div class="task-modal-header">
          <div>
            <div class="task-modal-title">${def.icon} ${def.nameAr} ${sabTag} ${fakeTag}</div>
            <div class="task-modal-sub">${def.location} • ${t(`taskModal.templates.${def.template}`)} • +${def.reward}% / −${def.penalty}%</div>
          </div>
          <button id="tm-close-btn" type="button" class="btn-danger" style="padding:6px 12px;border-radius:10px;min-height:36px;">
            ${t('taskModal.close')}
          </button>
        </div>

        <div class="tm-flavor">${def.flavorAr}</div>

        <div class="tm-timer-row">
          <span>${t('taskModal.timeRemaining')}: <strong id="tm-sec">${def.duration}s</strong></span>
          <div class="tm-timer-bar"><div id="tm-timer-fill" class="tm-timer-fill" style="background:${
            isSabotaged ? '#ef4444' : def.accentColor
          }"></div></div>
        </div>

        <div id="tm-body" class="tm-body"></div>
      </div>
    `;

    const bodyEl = this.container.querySelector<HTMLElement>('#tm-body')!;
    const secEl = this.container.querySelector<HTMLElement>('#tm-sec')!;
    const fillEl = this.container.querySelector<HTMLElement>('#tm-timer-fill')!;
    const closeBtn = this.container.querySelector<HTMLButtonElement>('#tm-close-btn')!;

    closeBtn.addEventListener('click', () => {
      if (this.activeTaskId !== taskId) return;
      this.closeInternal();
      this.callbacks.onCancel(taskId);
    });

    const deadlineAt = task.deadlineAt ?? Date.now() + def.duration * 1000;
    const totalMs = Math.max(1000, deadlineAt - (task.startedAt ?? Date.now()));

    const updateTimer = () => {
      const leftMs = Math.max(0, deadlineAt - Date.now());
      secEl.textContent = `${Math.ceil(leftMs / 1000)}s`;
      fillEl.style.width = `${Math.max(0, Math.min(100, (leftMs / totalMs) * 100))}%`;
      if (leftMs <= 6000) fillEl.classList.add('danger');
      if (leftMs <= 0 && this.callbacks.onTimeout && this.activeTaskId === taskId) {
        this.closeInternal();
        this.callbacks.onTimeout(taskId);
      }
    };
    updateTimer();
    this.timerInterval = window.setInterval(updateTimer, 150);

    this.cleanupTemplate = mountTaskTemplate(def.template, {
      container: bodyEl,
      config: def.config,
      onTickSound: () => this.callbacks.onTickSound(),
      onSuccess: () => {
        if (this.activeTaskId !== taskId) return;
        this.closeInternal();
        this.callbacks.onSubmit(taskId, true);
      },
      onFail: () => {
        if (this.activeTaskId !== taskId) return;
        this.closeInternal();
        this.callbacks.onSubmit(taskId, false);
      },
    });
  }

  closeIfMatching(taskId: number): void {
    if (this.activeTaskId === taskId) {
      this.closeInternal();
    }
  }

  close(): void {
    this.closeInternal();
  }

  private closeInternal(): void {
    const cleanup = this.cleanupTemplate;
    this.cleanupTemplate = null;
    if (this.timerInterval !== null) {
      clearInterval(this.timerInterval);
      this.timerInterval = null;
    }
    this.activeTaskId = null;
    this.container.innerHTML = '';
    this.container.classList.add('hidden');
    if (cleanup) {
      try {
        cleanup();
      } catch {
        // ignore
      }
    }
  }
}
