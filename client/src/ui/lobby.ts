import QRCode from 'qrcode';
import {
  GamePhase,
  MAX_PLAYERS,
  MIN_PLAYERS,
  PLAYER_COLORS,
  type RoomState,
} from '@abyss/shared';
import { t } from '../i18n/index.js';
import type { SocketClient } from '../net/socketClient.js';

export class LobbyUI {
  private container: HTMLElement;
  private client: SocketClient;
  private devMode: boolean;
  private selectedColor: string = PLAYER_COLORS[0].hex;
  private playerName = '';
  private roomCodeInput = '';
  private errorMsg = '';
  private lanBaseUrl = window.location.origin;
  private qrDataUrl = '';
  private lastQrCode = '';
  private copied = false;

  constructor(container: HTMLElement, client: SocketClient, devMode: boolean) {
    this.container = container;
    this.client = client;
    this.devMode = devMode;

    const params = new URLSearchParams(window.location.search);
    const prefillCode = params.get('room');
    if (prefillCode) {
      this.roomCodeInput = prefillCode.toUpperCase().replace(/[^A-Z]/g, '').slice(0, 4);
    }

    const saved = this.client.loadSession();
    if (saved) {
      this.playerName = saved.name;
      this.selectedColor = saved.color || PLAYER_COLORS[0].hex;
      if (!this.roomCodeInput) this.roomCodeInput = saved.code;
    }

    this.fetchLanInfo();
    this.render(null);
  }

  private async fetchLanInfo(): Promise<void> {
    try {
      const res = await fetch('/api/lan-info');
      if (res.ok) {
        const data = (await res.json()) as { lanUrl?: string };
        if (data.lanUrl && window.location.hostname === 'localhost') {
          this.lanBaseUrl = data.lanUrl;
          if (this.client.room) this.updateQr(this.client.room.code);
        }
      }
    } catch {
      // keep window.location.origin
    }
  }

  private async updateQr(code: string): Promise<void> {
    const joinUrl = `${this.lanBaseUrl}/?room=${encodeURIComponent(code)}`;
    if (this.lastQrCode === joinUrl && this.qrDataUrl) return;
    this.lastQrCode = joinUrl;
    try {
      this.qrDataUrl = await QRCode.toDataURL(joinUrl, {
        width: 180,
        margin: 1,
        color: { dark: '#07111d', light: '#ffffff' },
      });
      const img = this.container.querySelector<HTMLImageElement>('#qr-img');
      if (img) img.src = this.qrDataUrl;
    } catch {
      this.qrDataUrl = '';
    }
  }

  render(room: RoomState | null): void {
    if (room && room.phase !== GamePhase.LOBBY) {
      this.container.classList.add('hidden');
      return;
    }
    this.container.classList.remove('hidden');

    if (!room) {
      this.renderEntryView();
    } else {
      this.updateQr(room.code);
      this.renderRoomView(room);
    }
  }

  private renderEntryView(): void {
    const swatches = PLAYER_COLORS.map(
      (c) => `
        <button
          type="button"
          class="color-swatch ${c.hex === this.selectedColor ? 'selected' : ''}"
          style="background:${c.hex}"
          data-color="${c.hex}"
          title="${c.nameAr}"
          aria-label="${c.nameAr}"
        ></button>
      `
    ).join('');

    this.container.innerHTML = `
      <div class="lobby-card">
        <div class="brand-header">
          <img class="brand-logo" src="/assets/logo.png" alt="${t('app.title')}" />
          <div>
            <h1 class="brand-title">${t('app.title')}</h1>
            <p class="brand-subtitle">${t('app.subtitle')}</p>
            ${this.devMode ? `<span class="badge-dev">${t('lobby.devModeBadge')}</span>` : ''}
          </div>
        </div>

        <div class="field-group">
          <label class="field-label" for="player-name-input">${t('lobby.playerNamePlaceholder')}</label>
          <input
            id="player-name-input"
            class="text-input"
            type="text"
            maxlength="18"
            autocomplete="nickname"
            placeholder="${t('lobby.playerNamePlaceholder')}"
            value="${this.escapeAttr(this.playerName)}"
          />
        </div>

        <div class="field-group">
          <span class="field-label">${t('lobby.chooseColor')}</span>
          <div class="color-grid">${swatches}</div>
        </div>

        <div class="actions-row">
          <button id="btn-create-room" type="button" class="btn btn-primary">
            ${t('lobby.createRoom')}
          </button>
        </div>

        <hr class="divider" />

        <div class="field-group">
          <label class="field-label" for="room-code-input">${t('lobby.joinRoom')}</label>
          <input
            id="room-code-input"
            class="text-input code-input"
            type="text"
            maxlength="4"
            autocapitalize="characters"
            autocorrect="off"
            placeholder="${t('lobby.roomCodePlaceholder')}"
            value="${this.escapeAttr(this.roomCodeInput)}"
          />
        </div>

        <div class="actions-row">
          <button id="btn-join-room" type="button" class="btn btn-secondary">
            ${t('lobby.joinRoom')}
          </button>
        </div>

        ${this.errorMsg ? `<div class="error-banner">${this.errorMsg}</div>` : ''}
        <p class="hint-text">${t('lobby.reconnectHint')}</p>
      </div>
    `;

    const nameInput = this.container.querySelector<HTMLInputElement>('#player-name-input')!;
    const codeInput = this.container.querySelector<HTMLInputElement>('#room-code-input')!;

    nameInput.addEventListener('input', () => {
      this.playerName = nameInput.value;
    });
    codeInput.addEventListener('input', () => {
      this.roomCodeInput = codeInput.value.toUpperCase().replace(/[^A-Z]/g, '').slice(0, 4);
      codeInput.value = this.roomCodeInput;
    });

    this.container.querySelectorAll<HTMLButtonElement>('.color-swatch').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.selectedColor = btn.dataset.color ?? PLAYER_COLORS[0].hex;
        this.renderEntryView();
      });
    });

    this.container.querySelector('#btn-create-room')?.addEventListener('click', async () => {
      this.errorMsg = '';
      const res = await this.client.createRoom(this.playerName, this.selectedColor, this.devMode);
      if (!res.ok) {
        this.errorMsg = t(`errors.${res.error ?? 'INVALID_NAME'}`);
        this.renderEntryView();
      }
    });

    this.container.querySelector('#btn-join-room')?.addEventListener('click', async () => {
      this.errorMsg = '';
      const res = await this.client.joinRoom(this.roomCodeInput, this.playerName, this.selectedColor);
      if (!res.ok) {
        this.errorMsg = t(`errors.${res.error ?? 'ROOM_NOT_FOUND'}`);
        this.renderEntryView();
      }
    });
  }

  private renderRoomView(room: RoomState): void {
    const isHost = room.hostId === this.client.playerId;
    const canStartNormal = room.players.length >= MIN_PLAYERS && room.players.length <= MAX_PLAYERS;
    const joinUrl = `${this.lanBaseUrl}/?room=${encodeURIComponent(room.code)}`;

    const playersHtml = room.players
      .map(
        (p) => `
        <li class="player-item">
          <span class="player-dot" style="background:${p.color}"></span>
          <span class="player-name">${this.escapeHtml(p.name)}</span>
          ${p.isHost ? `<span class="player-tag">${t('lobby.hostBadge')}</span>` : ''}
          ${p.isBot ? `<span class="player-tag bot">${t('lobby.botBadge')}</span>` : ''}
          ${!p.connected ? `<span class="player-tag">${t('lobby.offlineBadge')}</span>` : ''}
        </li>
      `
      )
      .join('');

    this.container.innerHTML = `
      <div class="lobby-card">
        <div class="room-code-box">
          <div>
            <div class="field-label" style="margin:0">${t('hud.roomLabel')}</div>
            <div class="room-code-value">${room.code}</div>
          </div>
          <button id="btn-copy-link" type="button" class="btn btn-secondary" style="flex:0 0 auto">
            ${this.copied ? t('lobby.copied') : t('lobby.copyLink')}
          </button>
        </div>

        <div class="room-grid">
          <div>
            <div class="field-label">${t('lobby.playersTitle')} (${room.players.length}/${MAX_PLAYERS})</div>
            <ul class="player-list">${playersHtml}</ul>
          </div>
          <div class="qr-panel">
            <img id="qr-img" src="${this.qrDataUrl}" alt="QR" />
            <div class="qr-caption">${t('lobby.qrTitle')}</div>
          </div>
        </div>

        ${
          isHost && (this.devMode || room.devMode)
            ? `
          <div class="actions-row">
            <button id="btn-add-bot" type="button" class="btn btn-secondary" ${
              room.players.length >= MAX_PLAYERS ? 'disabled' : ''
            }>
              ${t('lobby.devAddBot')}
            </button>
            <button id="btn-remove-bot" type="button" class="btn btn-secondary">
              ${t('lobby.devRemoveBot')}
            </button>
          </div>
        `
            : ''
        }

        <div class="actions-row">
          ${
            isHost
              ? `
            <button id="btn-start-game" type="button" class="btn btn-primary" ${
              canStartNormal ? '' : 'disabled'
            }>
              ${t('lobby.startGame')}
            </button>
            ${
              this.devMode || room.devMode
                ? `
              <button id="btn-solo-start" type="button" class="btn btn-secondary">
                ${t('lobby.devSoloStart')}
              </button>
              <button id="btn-boss-start" type="button" class="btn btn-danger">
                🦑 اختبار الأخطبوط
              </button>
            `
                : ''
            }
          `
              : `<p class="hint-text" style="width:100%">${t('lobby.minPlayersHint')}</p>`
          }
        </div>

        <div class="actions-row">
          <button id="btn-leave-room" type="button" class="btn btn-danger">
            ${t('lobby.leaveRoom')}
          </button>
        </div>

        ${this.errorMsg ? `<div class="error-banner">${this.errorMsg}</div>` : ''}
        <p class="hint-text">${joinUrl}</p>
      </div>
    `;

    this.container.querySelector('#btn-copy-link')?.addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(joinUrl);
        this.copied = true;
        this.renderRoomView(room);
        setTimeout(() => {
          this.copied = false;
          if (this.client.room?.phase === GamePhase.LOBBY) this.renderRoomView(this.client.room);
        }, 1600);
      } catch {
        // ignore clipboard error
      }
    });

    this.container.querySelector('#btn-add-bot')?.addEventListener('click', async () => {
      const res = await this.client.devAddBot();
      if (!res.ok) {
        this.errorMsg = t(`errors.${res.error ?? 'ROOM_FULL'}`);
        this.renderRoomView(room);
      }
    });

    this.container.querySelector('#btn-remove-bot')?.addEventListener('click', async () => {
      await this.client.devRemoveBot();
    });

    this.container.querySelector('#btn-start-game')?.addEventListener('click', async () => {
      this.errorMsg = '';
      const res = await this.client.startGame(false);
      if (!res.ok) {
        this.errorMsg = t(`errors.${res.error ?? 'NOT_ENOUGH_PLAYERS'}`);
        this.renderRoomView(room);
      }
    });

    this.container.querySelector('#btn-solo-start')?.addEventListener('click', async () => {
      this.errorMsg = '';
      const res = await this.client.startGame(true);
      if (!res.ok) {
        this.errorMsg = t(`errors.${res.error ?? 'NOT_ENOUGH_PLAYERS'}`);
        this.renderRoomView(room);
      }
    });

    this.container.querySelector('#btn-boss-start')?.addEventListener('click', async () => {
      this.errorMsg = '';
      const res = await this.client.devStartBoss();
      if (!res.ok) {
        this.errorMsg = t(`errors.${res.error ?? 'INVALID_PHASE'}`);
        this.renderRoomView(room);
      }
    });

    this.container.querySelector('#btn-leave-room')?.addEventListener('click', () => {
      this.errorMsg = '';
      this.client.leaveRoom();
    });
  }

  private escapeAttr(value: string): string {
    return value
      .replace(/&/g, '&amp;')
      .replace(/"/g, '&quot;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
  }

  private escapeHtml(value: string): string {
    return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  }
}
