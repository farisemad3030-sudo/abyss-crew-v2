import { GamePhase, type RoomState } from '@abyss/shared';

export interface MeetingCallbacks {
  onSendChat: (text: string) => void;
  onVote: (targetId: string | 'skip') => void;
  onReturnLobby: () => void;
}

export class MeetingOverlay {
  private container: HTMLElement;
  private callbacks: MeetingCallbacks;
  private timerId: number | null = null;
  private currentRoom: RoomState | null = null;
  private localPlayerId: string | null = null;
  private draftText = '';

  constructor(container: HTMLElement, callbacks: MeetingCallbacks) {
    this.container = container;
    this.callbacks = callbacks;
  }

  update(room: RoomState | null, localPlayerId: string | null): void {
    this.currentRoom = room;
    this.localPlayerId = localPlayerId;

    if (!room) {
      this.hide();
      return;
    }

    if (room.phase === GamePhase.BOSS_INTRO) {
      this.clearTimer();
      this.renderBossIntro(room, localPlayerId);
      return;
    }

    if (room.phase !== GamePhase.MEETING || !room.meeting) {
      this.hide();
      return;
    }

    this.container.classList.remove('hidden');
    this.renderMeeting(room, localPlayerId);
    this.ensureTimer();
  }

  private renderBossIntro(_room: RoomState, _localPlayerId: string | null): void {
    this.container.classList.remove('hidden');
    this.container.innerHTML = `
      <div class="role-card saboteur">
        <div class="role-icon">🦑</div>
        <h2 class="role-title">تم طرد المخرّب!</h2>
        <p class="role-desc">
          الأخطبوط العملاق يصعد من الأعماق بـ 3 أذرع!
          عاد الجميع كفريق واحد للنجاة — استعدوا للمعركة!
        </p>
      </div>
    `;
  }

  private renderMeeting(room: RoomState, localPlayerId: string | null): void {
    const meeting = room.meeting!;
    const me = room.players.find((p) => p.id === localPlayerId);
    const isSpectator = Boolean(me?.isSpectator);
    const alreadyVoted = Boolean(localPlayerId && meeting.votedPlayerIds.includes(localPlayerId));
    const secLeft = Math.max(0, Math.ceil((meeting.stageEndsAt - Date.now()) / 1000));

    const stageLabel =
      meeting.stage === 'discussion'
        ? '💬 وقت النقاش'
        : meeting.stage === 'voting'
        ? '🗳️ وقت التصويت السري'
        : '📢 نتيجة التصويت';

    const chatHtml = meeting.messages
      .map(
        (m) => `
        <div class="chat-msg">
          <span class="chat-sender" style="color:${m.senderColor}">${this.escape(m.senderName)}:</span>
          <span>${this.escape(m.text)}</span>
        </div>
      `
      )
      .join('');

    const playersHtml = room.players
      .map((p) => {
        const voted = meeting.votedPlayerIds.includes(p.id);
        const canVoteTarget =
          meeting.stage === 'voting' && !isSpectator && !alreadyVoted && !p.isSpectator;
        const voteCount = meeting.result?.tally[p.id] ?? 0;
        return `
          <div class="meeting-player ${p.isSpectator ? 'spectator' : ''}">
            <span class="player-dot" style="background:${p.color}"></span>
            <span class="player-name">${this.escape(p.name)} ${p.isSpectator ? '👻' : ''}</span>
            ${voted && meeting.stage !== 'result' ? '<span class="player-tag">صوّت ✓</span>' : ''}
            ${meeting.stage === 'result' && voteCount > 0 ? `<span class="player-tag">${voteCount} صوت</span>` : ''}
            ${
              canVoteTarget
                ? `<button type="button" class="btn btn-danger vote-target-btn" data-id="${p.id}" style="flex:0 0 auto;min-height:32px;padding:4px 12px;font-size:0.82rem;">تصويت</button>`
                : ''
            }
          </div>
        `;
      })
      .join('');

    let resultBanner = '';
    if (meeting.stage === 'result' && meeting.result) {
      const r = meeting.result;
      if (r.isTie) resultBanner = '<div class="meeting-result-box">⚖️ تعادل في الأصوات — لم يتم طرد أحد!</div>';
      else if (r.wasSkip) resultBanner = '<div class="meeting-result-box">⏭️ تم تخطي التصويت — لم يتم طرد أحد.</div>';
      else if (r.wasSaboteur)
        resultBanner = `<div class="meeting-result-box crew">🎯 تم طرد ${this.escape(r.ejectedName ?? '')} — كان هو المخرّب!</div>`;
      else
        resultBanner = `<div class="meeting-result-box danger">😢 تم طرد ${this.escape(r.ejectedName ?? '')} — كان بريئاً! (−10% سلامة)</div>`;
    }

    // Preserve chat input focus if user is typing
    const activeInput = this.container.querySelector<HTMLInputElement>('#meeting-chat-input');
    if (activeInput) this.draftText = activeInput.value;
    const wasFocused = document.activeElement === activeInput;

    this.container.innerHTML = `
      <div class="meeting-card">
        <div class="meeting-header">
          <div>
            <h2 class="task-modal-title" style="margin:0">🔔 اجتماع طارئ</h2>
            <div class="task-modal-sub">دعا إليه: ${this.escape(meeting.callerName)} • ${stageLabel}</div>
          </div>
          <div class="hud-pill timer-pill">⏱ <strong id="meeting-sec">${secLeft}s</strong></div>
        </div>

        ${resultBanner}

        <div class="meeting-body">
          <div class="meeting-players-col">
            <div class="field-label">الطاقم</div>
            <div class="meeting-players-list">${playersHtml}</div>
            ${
              meeting.stage === 'voting' && !isSpectator && !alreadyVoted
                ? `<button id="meeting-skip-btn" type="button" class="btn btn-secondary" style="width:100%;margin-top:8px;">⏭️ تخطي التصويت</button>`
                : ''
            }
          </div>

          <div class="meeting-chat-col">
            <div class="field-label">الشات النصي</div>
            <div id="meeting-chat-list" class="meeting-chat-list">
              ${chatHtml || '<div class="hint-text">لا توجد رسائل بعد...</div>'}
            </div>
            ${
              !isSpectator && meeting.stage !== 'result'
                ? `
              <form id="meeting-chat-form" class="meeting-chat-form">
                <input id="meeting-chat-input" class="text-input" type="text" maxlength="160" placeholder="اكتب رسالتك..." value="${this.escapeAttr(this.draftText)}" />
                <button type="submit" class="btn btn-primary" style="flex:0 0 auto;min-height:42px;">إرسال</button>
              </form>
            `
                : isSpectator
                ? '<div class="hint-text">👻 أنت في وضع المتفرج (لا يمكنك الكتابة أو التصويت)</div>'
                : ''
            }
          </div>
        </div>
      </div>
    `;

    const chatList = this.container.querySelector<HTMLElement>('#meeting-chat-list');
    if (chatList) chatList.scrollTop = chatList.scrollHeight;

    const inputEl = this.container.querySelector<HTMLInputElement>('#meeting-chat-input');
    if (inputEl && wasFocused) {
      inputEl.focus();
      inputEl.setSelectionRange(inputEl.value.length, inputEl.value.length);
    }

    this.container.querySelector('#meeting-chat-form')?.addEventListener('submit', (e) => {
      e.preventDefault();
      const val = inputEl?.value.trim() ?? '';
      if (!val) return;
      this.draftText = '';
      if (inputEl) inputEl.value = '';
      this.callbacks.onSendChat(val);
    });

    this.container.querySelectorAll<HTMLButtonElement>('.vote-target-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const targetId = btn.dataset.id;
        if (targetId) this.callbacks.onVote(targetId);
      });
    });

    this.container.querySelector('#meeting-skip-btn')?.addEventListener('click', () => {
      this.callbacks.onVote('skip');
    });
  }

  private ensureTimer(): void {
    if (this.timerId !== null) return;
    this.timerId = window.setInterval(() => {
      const secEl = this.container.querySelector<HTMLElement>('#meeting-sec');
      const endsAt = this.currentRoom?.meeting?.stageEndsAt;
      if (secEl && endsAt) {
        secEl.textContent = `${Math.max(0, Math.ceil((endsAt - Date.now()) / 1000))}s`;
      }
    }, 250);
  }

  private clearTimer(): void {
    if (this.timerId !== null) {
      clearInterval(this.timerId);
      this.timerId = null;
    }
  }

  hide(): void {
    this.clearTimer();
    this.draftText = '';
    this.container.classList.add('hidden');
    this.container.innerHTML = '';
  }

  private escape(v: string): string {
    return v.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  }

  private escapeAttr(v: string): string {
    return this.escape(v).replace(/"/g, '&quot;');
  }
}
