import { t } from '../i18n/index.js';

export interface TouchVector {
  moveX: number;
  moveY: number;
  interact: boolean;
}

export class TouchControls {
  private container: HTMLElement;
  private zoneEl!: HTMLElement;
  private knobEl!: HTMLElement;
  private interactBtn!: HTMLButtonElement;
  private activePointerId: number | null = null;
  private maxRadius = 42;

  public state: TouchVector = { moveX: 0, moveY: 0, interact: false };

  constructor(container: HTMLElement) {
    this.container = container;
    this.mount();
  }

  private mount(): void {
    this.container.innerHTML = `
      <div id="joystick-zone" class="joystick-zone" aria-label="عصا التحكم">
        <div id="joystick-knob" class="joystick-knob"></div>
      </div>
      <button id="touch-interact-btn" type="button" class="touch-interact-btn">
        ${t('hud.interact')}
      </button>
    `;

    this.zoneEl = this.container.querySelector('#joystick-zone')!;
    this.knobEl = this.container.querySelector('#joystick-knob')!;
    this.interactBtn = this.container.querySelector('#touch-interact-btn')!;

    this.zoneEl.addEventListener('pointerdown', (e) => {
      if (this.activePointerId !== null) return;
      this.activePointerId = e.pointerId;
      this.zoneEl.setPointerCapture(e.pointerId);
      this.updateStick(e.clientX, e.clientY);
    });

    this.zoneEl.addEventListener('pointermove', (e) => {
      if (e.pointerId !== this.activePointerId) return;
      this.updateStick(e.clientX, e.clientY);
    });

    const resetStick = (e: PointerEvent) => {
      if (e.pointerId !== this.activePointerId) return;
      this.activePointerId = null;
      this.state.moveX = 0;
      this.state.moveY = 0;
      this.knobEl.style.transform = 'translate(0px, 0px)';
    };

    this.zoneEl.addEventListener('pointerup', resetStick);
    this.zoneEl.addEventListener('pointercancel', resetStick);

    this.interactBtn.addEventListener('pointerdown', () => {
      this.state.interact = true;
    });
    this.interactBtn.addEventListener('pointerup', () => {
      this.state.interact = false;
    });
    this.interactBtn.addEventListener('pointercancel', () => {
      this.state.interact = false;
    });
  }

  private updateStick(clientX: number, clientY: number): void {
    const rect = this.zoneEl.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    let dx = clientX - cx;
    let dy = clientY - cy;
    const dist = Math.hypot(dx, dy);
    if (dist > this.maxRadius) {
      dx = (dx / dist) * this.maxRadius;
      dy = (dy / dist) * this.maxRadius;
    }

    this.knobEl.style.transform = `translate(${dx}px, ${dy}px)`;
    const deadzone = 0.16;
    const nx = dx / this.maxRadius;
    const ny = dy / this.maxRadius;
    this.state.moveX = Math.abs(nx) < deadzone ? 0 : nx;
    this.state.moveY = Math.abs(ny) < deadzone ? 0 : ny;
  }

  setVisible(visible: boolean): void {
    this.container.classList.toggle('hidden', !visible);
  }

  setInteractReady(ready: boolean): void {
    this.interactBtn.classList.toggle('ready', ready);
  }
}
