import { GamePhase, type BossState, type RoomState } from '@abyss/shared';

export type BossActionType =
  | 'pin_tentacle'
  | 'strike_tentacle'
  | 'repair_plank'
  | 'rescue_player'
  | 'charge_cannon'
  | 'fire_cannon';

export class BossHud {
  private container: HTMLElement;
  private onAction: (action: BossActionType, tentacleId?: number) => void;
  private lastSignature = '';

  constructor(
    container: HTMLElement,
    onAction: (action: BossActionType, tentacleId?: number) => void
  ) {
    this.container = container;
    this.onAction = onAction;
  }

  update(phase: GamePhase | null, boss: BossState | null, room: RoomState | null): void {
    if (phase !== GamePhase.BOSS_FIGHT || !boss) {
      if (!this.container.classList.contains('hidden')) {
        this.container.classList.add('hidden');
        this.container.innerHTML = '';
        this.lastSignature = '';
      }
      return;
    }

    const lastStandSec =
      boss.stage === 'last_stand' && boss.lastStandEndsAt
        ? Math.max(0, Math.ceil((boss.lastStandEndsAt - Date.now()) / 1000))
        : 0;
    const grabSec =
      boss.grabbedPlayerId && boss.grabEndsAt
        ? Math.max(0, Math.ceil((boss.grabEndsAt - Date.now()) / 1000))
        : 0;

    const sig = JSON.stringify({
      s: boss.stage,
      hp: boss.headHp,
      t: boss.tentacles.map((x) => [x.hp, x.severed, x.pinnedBy.length]),
      pr: boss.pinsRequired,
      bp: boss.brokenPlanks,
      gp: boss.grabbedPlayerId,
      gs: grabSec,
      cc: boss.cannonCharge,
      ls: lastStandSec,
      tt: boss.tiltTarget,
    });
    if (sig === this.lastSignature) return;
    this.lastSignature = sig;

    this.container.classList.remove('hidden');

    const stageTitle =
      boss.stage === 'tentacles'
        ? `المرحلة 1: اقطع الأذرع الثلاثة (ثبّت بـ ${boss.pinsRequired} ثم اضرب بالحربة)`
        : boss.stage === 'head'
        ? 'المرحلة 2: اشحن المدفع الرئيسي وأطلق على الرأس!'
        : `المرحلة 3: الأخطبوط يحتضر! اصمد لمدة ${lastStandSec} ثانية!`;

    const tiltHint =
      boss.tiltTarget > 0
        ? '⚖️ السفينة تميل يميناً — تحرك لليسار!'
        : boss.tiltTarget < 0
        ? '⚖️ السفينة تميل يساراً — تحرك لليمين!'
        : '';

    const grabbedName = boss.grabbedPlayerId
      ? room?.players.find((p) => p.id === boss.grabbedPlayerId)?.name ?? 'لاعب'
      : null;

    const tentaclesHtml =
      boss.stage === 'tentacles'
        ? boss.tentacles
            .map((t) => {
              if (t.severed) {
                return `<div class="boss-tentacle severed">✅ ${t.nameAr} (مقطوع)</div>`;
              }
              const pinned = t.pinnedBy.length >= boss.pinsRequired;
              return `
                <div class="boss-tentacle ${pinned ? 'pinned' : ''}">
                  <div>
                    <strong>${t.nameAr}</strong>
                    <small>HP: ${t.hp}/${t.maxHp} • شبكة: ${t.pinnedBy.length}/${boss.pinsRequired}</small>
                  </div>
                  <div class="boss-tentacle-btns">
                    <button type="button" class="btn btn-secondary boss-act-btn" data-act="pin_tentacle" data-tid="${t.id}">🕸️ تثبيت</button>
                    <button type="button" class="btn btn-danger boss-act-btn" data-act="strike_tentacle" data-tid="${t.id}">⚔️ حربة</button>
                  </div>
                </div>
              `;
            })
            .join('')
        : '';

    this.container.innerHTML = `
      <div class="boss-panel">
        <div class="boss-title">🦑 الأخطبوط العملاق — ${stageTitle}</div>
        <div class="hud-bar" style="height:10px;margin:6px 0 8px;">
          <div class="hud-bar-fill integrity danger" style="width:${Math.round(
            (boss.headHp / boss.headMaxHp) * 100
          )}%"></div>
        </div>
        ${tiltHint ? `<div class="boss-alert">${tiltHint}</div>` : ''}
        ${
          grabbedName
            ? `<div class="boss-alert">🚨 ${grabbedName} مخطوف (${grabSec}ث)! <button type="button" class="btn btn-primary boss-act-btn" data-act="rescue_player" style="min-height:30px;padding:3px 10px;font-size:0.8rem;">🛟 إنقاذ</button></div>`
            : ''
        }
        ${tentaclesHtml ? `<div class="boss-tentacles-row">${tentaclesHtml}</div>` : ''}
        <div class="boss-actions-row">
          ${
            boss.brokenPlanks > 0
              ? `<button type="button" class="btn btn-primary boss-act-btn" data-act="repair_plank">🪵 ترميم ألواح (${boss.brokenPlanks})</button>`
              : ''
          }
          ${
            boss.stage === 'head'
              ? `
                <button type="button" class="btn btn-secondary boss-act-btn" data-act="charge_cannon">💣 شحن المدفع (${boss.cannonCharge}%)</button>
                <button type="button" class="btn btn-danger boss-act-btn" data-act="fire_cannon" ${
                  boss.cannonCharge < 100 ? 'disabled' : ''
                }>🔥 إطلاق المدفع!</button>
              `
              : ''
          }
        </div>
      </div>
    `;

    this.container.querySelectorAll<HTMLButtonElement>('.boss-act-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const act = btn.dataset.act as BossActionType;
        const tid = btn.dataset.tid !== undefined ? Number(btn.dataset.tid) : undefined;
        this.onAction(act, tid);
      });
    });
  }
}
