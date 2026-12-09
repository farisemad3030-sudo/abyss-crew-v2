import { GamePhase, type PrivatePlayerData, type RoomState } from '@abyss/shared';
import { t } from '../i18n/index.js';

export class RoleRevealOverlay {
  private container: HTMLElement;
  private countdownTimer: number | null = null;

  constructor(container: HTMLElement) {
    this.container = container;
  }

  update(room: RoomState | null, priv: PrivatePlayerData | null): void {
    if (!room || room.phase !== GamePhase.ROLE_REVEAL || !priv) {
      this.hide();
      return;
    }

    const isSab = priv.role === 'saboteur';
    this.container.classList.remove('hidden');
    this.container.innerHTML = `
      <div class="role-card ${isSab ? 'saboteur' : 'crew'}">
        <div class="role-eyebrow">${t('role.revealTitle')}</div>
        <div class="role-icon">${isSab ? '🦑' : '⚓'}</div>
        <h2 class="role-title">${isSab ? t('role.saboteurTitle') : t('role.crewTitle')}</h2>
        <p class="role-desc">${isSab ? t('role.saboteurDesc') : t('role.crewDesc')}</p>
        <div class="role-countdown">${t('role.startingIn')} <strong id="role-sec">3</strong>...</div>
      </div>
    `;

    this.clearTimer();
    const endsAt = room.roleRevealEndsAt ?? Date.now() + 3000;
    const secEl = this.container.querySelector<HTMLElement>('#role-sec');
    const tick = () => {
      if (!secEl) return;
      const left = Math.max(1, Math.ceil((endsAt - Date.now()) / 1000));
      secEl.textContent = String(left);
    };
    tick();
    this.countdownTimer = window.setInterval(tick, 200);
  }

  private clearTimer(): void {
    if (this.countdownTimer !== null) {
      clearInterval(this.countdownTimer);
      this.countdownTimer = null;
    }
  }

  hide(): void {
    this.clearTimer();
    this.container.classList.add('hidden');
    this.container.innerHTML = '';
  }
}

export class GameOverOverlay {
  private container: HTMLElement;
  private onReturnLobby: () => void;

  constructor(container: HTMLElement, onReturnLobby: () => void) {
    this.container = container;
    this.onReturnLobby = onReturnLobby;
  }

  update(room: RoomState | null, localPlayerId: string | null): void {
    if (!room || room.phase !== GamePhase.GAME_OVER || !room.gameOver) {
      this.container.classList.add('hidden');
      this.container.innerHTML = '';
      return;
    }

    const summary = room.gameOver;
    const crewWon = summary.winner === 'crew';
    const isHost = room.hostId === localPlayerId;

    let reasonText = t('gameOver.crewWinReasonTasks');
    if (summary.reason === 'boss_defeated') {
      reasonText = '⚓🦑 تم هزيمة الأخطبوط العملاق! ربطه الطاقم بالسفينة وسحبه للميناء بسلام!';
    } else if (summary.reason === 'integrity_zero') {
      reasonText = t('gameOver.saboteurWinReasonIntegrity');
    } else if (summary.reason === 'timeout') {
      reasonText = t('gameOver.saboteurWinReasonTimeout');
    } else if (summary.reason === 'sabotage_overload') {
      reasonText = 'تراكمت 5 تخريبات غير مُصلَحة وغرقت السفينة!';
    } else if (summary.reason === 'saboteur_majority') {
      reasonText = 'سيطر المخرّب على السفينة بعد تقلص عدد الطاقم!';
    } else if (summary.reason === 'all_eliminated') {
      reasonText = 'سحب الأخطبوط جميع أفراد الطاقم إلى الأعماق!';
    }

    this.container.classList.remove('hidden');
    this.container.innerHTML = `
      <div class="gameover-card ${crewWon ? 'crew' : 'saboteur'}">
        <div class="role-icon">${crewWon ? '🏆' : '🌊'}</div>
        <h2 class="role-title">${crewWon ? t('gameOver.crewWinTitle') : t('gameOver.saboteurWinTitle')}</h2>
        <p class="role-desc">${reasonText}</p>
        <div class="gameover-stats">
          <div>${t('gameOver.saboteurWas')}: <strong>${this.escapeHtml(summary.saboteurName)}</strong></div>
          <div>${t('hud.integrity')}: <strong>${summary.finalIntegrity}%</strong></div>
          <div>${t('hud.tasksProgress')}: <strong>${summary.completedTasks} / ${summary.totalCrewTasks}</strong></div>
          ${
            summary.saboteurActions && summary.saboteurActions.length > 0
              ? `<div style="margin-top:8px;text-align:right;font-size:0.84rem;border-top:1px solid rgba(148,163,184,0.2);padding-top:8px;">
                  <strong>سجل أفعال المخرّب:</strong>
                  <ul style="margin:4px 0 0;padding-inline-start:18px;">
                    ${summary.saboteurActions
                      .slice(0, 8)
                      .map((a) => `<li>${this.escapeHtml(a)}</li>`)
                      .join('')}
                  </ul>
                </div>`
              : ''
          }
        </div>
        ${
          isHost
            ? `<button id="go-return-btn" type="button" class="btn btn-primary" style="width:100%;margin-top:16px;">${t('gameOver.returnToLobby')}</button>`
            : `<p class="hint-text" style="margin-top:14px;">${t('gameOver.waitingForHost')}</p>`
        }
      </div>
    `;

    this.container.querySelector('#go-return-btn')?.addEventListener('click', () => {
      this.onReturnLobby();
    });
  }

  private escapeHtml(v: string): string {
    return v.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  }
}

export class ToastBanner {
  private el: HTMLElement;
  private timer: number | null = null;

  constructor(el: HTMLElement) {
    this.el = el;
  }

  show(message: string, tone: 'success' | 'danger' | 'info' = 'info'): void {
    if (this.timer !== null) clearTimeout(this.timer);
    this.el.textContent = message;
    this.el.className = `toast-banner ${tone}`;
    this.timer = window.setTimeout(() => {
      this.el.classList.add('hidden');
      this.timer = null;
    }, 2600);
  }
}
