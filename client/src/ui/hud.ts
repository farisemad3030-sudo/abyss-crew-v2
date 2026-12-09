import {
  GamePhase,
  getTaskDefinition,
  SHIP_MAP,
  type DeckIndex,
  type PrivatePlayerData,
  type RoomState,
} from '@abyss/shared';
import { t } from '../i18n/index.js';
import type { ConnectionStatus } from '../net/socketClient.js';

const DECK_KEYS: Record<DeckIndex, string> = {
  0: 'decks.upper',
  1: 'decks.middle',
  2: 'decks.hold',
};

function formatTime(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`;
}

export interface HudCallbacks {
  onLeave: () => void;
  onToggleMute: () => boolean;
  onInteractClick: () => void;
  onCallMeeting: () => void;
  onSabotageTask: () => void;
  onSabotageLeak: () => void;
  onSabotageBlackout: () => void;
  onSabotageVent: () => void;
}

export class HudUI {
  private container: HTMLElement;
  private callbacks: HudCallbacks;
  private roomCodeEl!: HTMLElement;
  private deckEl!: HTMLElement;
  private statusDotEl!: HTMLElement;
  private statusTextEl!: HTMLElement;
  private integrityTextEl!: HTMLElement;
  private integrityFillEl!: HTMLElement;
  private timerEl!: HTMLElement;
  private progressTextEl!: HTMLElement;
  private progressFillEl!: HTMLElement;
  private tasksListEl!: HTMLElement;
  private tasksTitleEl!: HTMLElement;
  private taskPromptEl!: HTMLButtonElement;
  private muteBtnEl!: HTMLButtonElement;
  private bellBtnEl!: HTMLButtonElement;
  private spectatorBadgeEl!: HTMLElement;
  private sabBarEl!: HTMLElement;
  private sabTaskBtnEl!: HTMLButtonElement;
  private sabLeakBtnEl!: HTMLButtonElement;
  private sabLightBtnEl!: HTMLButtonElement;
  private sabVentBtnEl!: HTMLButtonElement;
  private sabCountEl!: HTMLElement;
  private privateData: PrivatePlayerData | null = null;
  private sabotagedTaskIds: number[] = [];
  private isSpectator = false;

  constructor(container: HTMLElement, callbacks: HudCallbacks, initialMuted: boolean) {
    this.container = container;
    this.callbacks = callbacks;
    this.mount(initialMuted);
  }

  private mount(initialMuted: boolean): void {
    this.container.innerHTML = `
      <div class="hud-top">
        <div class="hud-pill">
          <span id="hud-status-dot" class="status-dot"></span>
          <span id="hud-status-text">${t('hud.connected')}</span>
          <span>•</span>
          <span>${t('hud.roomLabel')}: <strong id="hud-room-code">----</strong></span>
          <span>•</span>
          <span>${t('hud.deckLabel')}: <strong id="hud-deck">${t('decks.middle')}</strong></span>
        </div>

        <div class="hud-meters">
          <div class="hud-meter-box">
            <div class="hud-meter-label">
              <span>${t('hud.integrity')}</span>
              <strong id="hud-integrity-text">100%</strong>
            </div>
            <div class="hud-bar"><div id="hud-integrity-fill" class="hud-bar-fill integrity" style="width:100%"></div></div>
          </div>

          <div class="hud-meter-box">
            <div class="hud-meter-label">
              <span>${t('hud.tasksProgress')}</span>
              <strong id="hud-progress-text">0/0</strong>
            </div>
            <div class="hud-bar"><div id="hud-progress-fill" class="hud-bar-fill tasks" style="width:0%"></div></div>
          </div>

          <div class="hud-pill timer-pill">
            <span>⏱</span>
            <strong id="hud-timer">08:00</strong>
          </div>
        </div>

        <div class="hud-pill">
          <button id="hud-bell-btn" type="button" class="btn-primary" style="padding:3px 10px;border-radius:8px;font-size:0.78rem;min-height:28px;">
            🔔 اجتماع
          </button>
          <button id="hud-mute-btn" type="button" class="btn-secondary" style="padding:3px 10px;border-radius:8px;font-size:0.78rem;min-height:28px;">
            ${initialMuted ? `🔇 ${t('hud.unmuteSound')}` : `🔊 ${t('hud.muteSound')}`}
          </button>
          <button id="hud-leave-btn" type="button" class="btn-danger" style="padding:3px 10px;border-radius:8px;font-size:0.78rem;min-height:28px;">
            ${t('hud.leave')}
          </button>
        </div>
      </div>

      <div id="hud-spectator-badge" class="spectator-banner hidden">👻 وضع المتفرج — يمكنك المشاهدة بحرية</div>

      <aside class="my-tasks-card">
        <div id="hud-tasks-title" class="my-tasks-title">${t('hud.myTasksTitle')}</div>
        <ul id="hud-tasks-list" class="my-tasks-list"></ul>
      </aside>

      <div class="hud-bottom">
        <div id="saboteur-bar" class="saboteur-bar hidden">
          <span id="sab-count" class="sab-count">💣 0/5</span>
          <button id="sab-task-btn" type="button" class="btn btn-danger sab-btn">💣 تخريب</button>
          <button id="sab-leak-btn" type="button" class="btn btn-danger sab-btn">🌊 تسريب</button>
          <button id="sab-light-btn" type="button" class="btn btn-danger sab-btn">💡 إطفاء النور</button>
          <button id="sab-vent-btn" type="button" class="btn btn-secondary sab-btn">🕳️ ممر سري</button>
        </div>
        <button id="hud-task-prompt" type="button" class="task-prompt hidden"></button>
        <div class="controls-tip">${t('hud.controlsHint')}</div>
      </div>
    `;

    this.roomCodeEl = this.container.querySelector('#hud-room-code')!;
    this.deckEl = this.container.querySelector('#hud-deck')!;
    this.statusDotEl = this.container.querySelector('#hud-status-dot')!;
    this.statusTextEl = this.container.querySelector('#hud-status-text')!;
    this.integrityTextEl = this.container.querySelector('#hud-integrity-text')!;
    this.integrityFillEl = this.container.querySelector('#hud-integrity-fill')!;
    this.timerEl = this.container.querySelector('#hud-timer')!;
    this.progressTextEl = this.container.querySelector('#hud-progress-text')!;
    this.progressFillEl = this.container.querySelector('#hud-progress-fill')!;
    this.tasksListEl = this.container.querySelector('#hud-tasks-list')!;
    this.tasksTitleEl = this.container.querySelector('#hud-tasks-title')!;
    this.taskPromptEl = this.container.querySelector('#hud-task-prompt')!;
    this.muteBtnEl = this.container.querySelector('#hud-mute-btn')!;
    this.bellBtnEl = this.container.querySelector('#hud-bell-btn')!;
    this.spectatorBadgeEl = this.container.querySelector('#hud-spectator-badge')!;
    this.sabBarEl = this.container.querySelector('#saboteur-bar')!;
    this.sabTaskBtnEl = this.container.querySelector('#sab-task-btn')!;
    this.sabLeakBtnEl = this.container.querySelector('#sab-leak-btn')!;
    this.sabLightBtnEl = this.container.querySelector('#sab-light-btn')!;
    this.sabVentBtnEl = this.container.querySelector('#sab-vent-btn')!;
    this.sabCountEl = this.container.querySelector('#sab-count')!;

    this.bellBtnEl.addEventListener('click', () => this.callbacks.onCallMeeting());
    this.sabTaskBtnEl.addEventListener('click', () => this.callbacks.onSabotageTask());
    this.sabLeakBtnEl.addEventListener('click', () => this.callbacks.onSabotageLeak());
    this.sabLightBtnEl.addEventListener('click', () => this.callbacks.onSabotageBlackout());
    this.sabVentBtnEl.addEventListener('click', () => this.callbacks.onSabotageVent());

    this.container.querySelector('#hud-leave-btn')?.addEventListener('click', () => {
      this.callbacks.onLeave();
    });

    this.muteBtnEl.addEventListener('click', () => {
      const muted = this.callbacks.onToggleMute();
      this.muteBtnEl.textContent = muted
        ? `🔇 ${t('hud.unmuteSound')}`
        : `🔊 ${t('hud.muteSound')}`;
    });

    this.taskPromptEl.addEventListener('click', () => {
      this.callbacks.onInteractClick();
    });
  }

  setVisible(visible: boolean): void {
    this.container.classList.toggle('hidden', !visible);
  }

  updateRoom(room: RoomState | null, localPlayerId?: string | null): void {
    if (!room || room.phase === GamePhase.LOBBY) {
      this.setVisible(false);
      return;
    }
    this.setVisible(true);
    this.roomCodeEl.textContent = room.code;
    this.sabotagedTaskIds = room.sabotagedTaskIds;
    this.sabCountEl.textContent = `💣 ${room.sabotagedTaskIds.length}/5`;

    const me = room.players.find((p) => p.id === localPlayerId);
    this.isSpectator = Boolean(me?.isSpectator);
    this.spectatorBadgeEl.classList.toggle('hidden', !this.isSpectator);
    this.bellBtnEl.disabled = this.isSpectator || Boolean(me?.usedEmergencyBell) || room.phase !== GamePhase.PLAYING;
    this.bellBtnEl.textContent = me?.usedEmergencyBell ? '🔕 استُخدم' : '🔔 اجتماع';

    const showSab = this.privateData?.role === 'saboteur' && !this.isSpectator && room.phase === GamePhase.PLAYING;
    this.sabBarEl.classList.toggle('hidden', !showSab);

    this.updateMeters(room.integrity, room.timeLeftSec, room.completedTasks, room.targetTasks);
  }

  updateMeters(
    integrity: number,
    timeLeftSec: number,
    completedTasks: number,
    targetTasks: number
  ): void {
    this.integrityTextEl.textContent = `${integrity}%`;
    this.integrityFillEl.style.width = `${Math.max(0, Math.min(100, integrity))}%`;
    this.integrityFillEl.classList.toggle('warn', integrity <= 60 && integrity > 30);
    this.integrityFillEl.classList.toggle('danger', integrity <= 30);

    this.timerEl.textContent = formatTime(timeLeftSec);
    this.progressTextEl.textContent = `${completedTasks}/${targetTasks}`;
    const pct = targetTasks > 0 ? Math.min(100, (completedTasks / targetTasks) * 100) : 0;
    this.progressFillEl.style.width = `${pct}%`;
  }

  updatePrivateData(data: PrivatePlayerData | null): void {
    this.privateData = data;
    if (!data) {
      this.tasksListEl.innerHTML = '';
      return;
    }
    this.tasksTitleEl.textContent =
      data.role === 'saboteur' ? `🦑 ${t('hud.fakeTasksTitle')}` : `📋 ${t('hud.myTasksTitle')}`;

    this.tasksListEl.innerHTML = data.tasks
      .map((item) => {
        const def = getTaskDefinition(item.taskId);
        if (!def) return '';
        const done = item.status === 'completed';
        const deckLabel = t(DECK_KEYS[def.deck]);
        return `
          <li class="my-task-item ${done ? 'done' : ''}">
            <span>${done ? '✅' : '🔸'} ${def.nameAr}</span>
            <small>${deckLabel}</small>
          </li>
        `;
      })
      .join('');
  }

  updateLocalPlayer(deck: DeckIndex, nearTaskId: number | null, nearVentId: string | null = null): void {
    this.deckEl.textContent = t(DECK_KEYS[deck]);

    // Update Saboteur bar cooldowns & contextual buttons
    if (this.privateData?.role === 'saboteur' && !this.isSpectator) {
      const cd = this.privateData.saboteurCooldowns;
      const now = Date.now();
      const sabCd = cd ? Math.max(0, Math.ceil((cd.sabotageEndsAt - now) / 1000)) : 0;
      const leakCd = cd ? Math.max(0, Math.ceil((cd.leakEndsAt - now) / 1000)) : 0;
      const lightCd = cd ? Math.max(0, Math.ceil((cd.blackoutEndsAt - now) / 1000)) : 0;
      const ventCd = cd ? Math.max(0, Math.ceil((cd.ventEndsAt - now) / 1000)) : 0;
      const channeling = Boolean(cd?.channelTaskId && cd.channelEndsAt && now < cd.channelEndsAt);

      this.sabTaskBtnEl.disabled =
        nearTaskId === null || sabCd > 0 || channeling || this.sabotagedTaskIds.includes(nearTaskId);
      this.sabTaskBtnEl.textContent = channeling
        ? '⏳ جارٍ التخريب...'
        : sabCd > 0
        ? `💣 تخريب (${sabCd}ث)`
        : '💣 تخريب مهمة';

      this.sabLeakBtnEl.disabled = leakCd > 0;
      this.sabLeakBtnEl.textContent = leakCd > 0 ? `🌊 تسريب (${leakCd}ث)` : '🌊 فتح تسريب';

      this.sabLightBtnEl.disabled = lightCd > 0;
      this.sabLightBtnEl.textContent = lightCd > 0 ? `💡 إضاءة (${lightCd}ث)` : '💡 قطع الإضاءة';

      this.sabVentBtnEl.disabled = nearVentId === null || ventCd > 0;
      this.sabVentBtnEl.textContent = ventCd > 0 ? `🕳️ ممر (${ventCd}ث)` : '🕳️ ممر سري';
    }

    if (this.isSpectator) {
      this.taskPromptEl.classList.add('hidden');
      return;
    }

    if (nearTaskId !== null && this.privateData) {
      const isSabotaged = this.sabotagedTaskIds.includes(nearTaskId);
      const assigned = this.privateData.tasks.find(
        (item) => item.taskId === nearTaskId && item.status !== 'completed'
      );
      const canRepairSabotage = isSabotaged && this.privateData.role === 'crew';
      if (assigned || canRepairSabotage) {
        const spot = SHIP_MAP.task_spots.find((s) => s.id === nearTaskId);
        if (spot) {
          this.taskPromptEl.textContent = canRepairSabotage
            ? `[E] ⚠️ إصلاح: ${spot.nameAr}`
            : `[E] ${spot.nameAr}`;
          this.taskPromptEl.classList.remove('hidden');
          return;
        }
      }
    }
    this.taskPromptEl.classList.add('hidden');
  }

  updateStatus(status: ConnectionStatus): void {
    this.statusDotEl.className = `status-dot ${status}`;
    this.statusTextEl.textContent = t(`hud.${status}`);
  }
}
