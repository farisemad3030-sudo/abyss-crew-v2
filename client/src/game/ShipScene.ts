import Phaser from 'phaser';
import {
  GamePhase,
  SHIP_MAP,
  type BossState,
  type DeckIndex,
  type PlayerState,
  type PrivatePlayerData,
  type RoomState,
  type WorldSnapshot,
} from '@abyss/shared';

interface VisualPlayer {
  id: string;
  container: Phaser.GameObjects.Container;
  sprite: Phaser.GameObjects.Image;
  label: Phaser.GameObjects.Text;
  workingBadge: Phaser.GameObjects.Text;
  targetX: number;
  targetY: number;
  vx: number;
  vy: number;
  facing: 'left' | 'right';
  onLadder: boolean;
  workingTaskId: number | null;
  isSpectator: boolean;
  color: string;
  connected: boolean;
}

interface WaterBubble {
  x: number;
  y: number;
  r: number;
  speed: number;
  wobble: number;
}

export interface LocalPlayerTelemetry {
  deck: DeckIndex;
  nearTaskId: number | null;
  nearVentId: string | null;
}

export class ShipScene extends Phaser.Scene {
  private players = new Map<string, VisualPlayer>();
  private taskMarkers = new Map<number, Phaser.GameObjects.Arc>();
  private assignedPendingIds = new Set<number>();
  private assignedCompletedIds = new Set<number>();
  private sabotagedIds = new Set<number>();
  private floodGraphics!: Phaser.GameObjects.Graphics;
  private blackoutGraphics!: Phaser.GameObjects.Graphics;
  private stormGraphics!: Phaser.GameObjects.Graphics;
  private bossGraphics!: Phaser.GameObjects.Graphics;
  private octopusSprite!: Phaser.GameObjects.Image;
  private minimapGraphics!: Phaser.GameObjects.Graphics;
  private bubbles: WaterBubble[] = [];
  private rainDrops: Array<{ x: number; y: number; len: number; speed: number }> = [];
  private lightningAlpha = 0;
  private nextLightningAt = 6000;
  private integrity = 100;
  private localPlayerId: string | null = null;
  private localRole: 'crew' | 'saboteur' = 'crew';
  private blackoutActive = false;
  private bossState: BossState | null = null;
  private bossVisible = false;
  private floodLevel = 0.06;
  private wavePhase = 0;
  private activeNearTaskId: number | null = null;
  private pendingRoom: RoomState | null = null;

  public onLocalTelemetry?: (info: LocalPlayerTelemetry) => void;

  constructor() {
    super({ key: 'ShipScene' });
  }

  preload(): void {
    this.load.image('ocean-bg', '/assets/ocean-bg.png');
    this.load.image('sailor', '/assets/sailor.png');
    this.load.image('octopus', '/assets/octopus.png');
  }

  create(): void {
    this.cameras.main.setBounds(0, 0, SHIP_MAP.width, SHIP_MAP.height);
    this.cameras.main.setBackgroundColor('#07111d');

    const bg = this.add
      .image(SHIP_MAP.width / 2, SHIP_MAP.height / 2, 'ocean-bg')
      .setDisplaySize(SHIP_MAP.width + 200, SHIP_MAP.height + 120)
      .setScrollFactor(0.45, 0.35)
      .setAlpha(0.72);
    bg.setDepth(0);

    this.drawShipArchitecture();
    this.drawLadders();
    this.drawVents();
    this.drawTaskSpots();

    this.floodGraphics = this.add.graphics().setDepth(30);
    this.bossGraphics = this.add.graphics().setDepth(18);
    this.octopusSprite = this.add
      .image(SHIP_MAP.width / 2, 160, 'octopus')
      .setDisplaySize(340, 340)
      .setDepth(1)
      .setVisible(false);
    this.stormGraphics = this.add.graphics().setScrollFactor(0).setDepth(38);
    this.blackoutGraphics = this.add.graphics().setScrollFactor(0).setDepth(42);
    this.minimapGraphics = this.add.graphics().setScrollFactor(0).setDepth(50);

    this.rainDrops = Array.from({ length: 42 }, () => ({
      x: Math.random() * 1400,
      y: Math.random() * 900,
      len: 10 + Math.random() * 14,
      speed: 420 + Math.random() * 240,
    }));

    // Seed rising flood bubbles
    this.bubbles = Array.from({ length: 28 }, () => ({
      x: SHIP_MAP.walkableMinX + Math.random() * (SHIP_MAP.walkableMaxX - SHIP_MAP.walkableMinX),
      y: SHIP_MAP.deckFloors[2] - Math.random() * 120,
      r: 2 + Math.random() * 4,
      speed: 24 + Math.random() * 36,
      wobble: Math.random() * Math.PI * 2,
    }));

    if (this.pendingRoom) {
      this.syncRoom(this.pendingRoom, this.localPlayerId);
      this.pendingRoom = null;
    }
  }

  private drawShipArchitecture(): void {
    const g = this.add.graphics().setDepth(2);

    const deckBgs = [
      { y: 72, h: 248, color: 0x162b44, alpha: 0.35 },
      { y: 344, h: 276, color: 0x1d2633, alpha: 0.92 },
      { y: 644, h: 276, color: 0x131b26, alpha: 0.96 },
    ];

    for (const d of deckBgs) {
      g.fillStyle(d.color, d.alpha);
      g.fillRect(SHIP_MAP.walkableMinX, d.y, SHIP_MAP.walkableMaxX - SHIP_MAP.walkableMinX, d.h);
    }

    g.lineStyle(2, 0x334155, 0.45);
    for (let bx = 320; bx <= 2120; bx += 300) {
      g.lineBetween(bx, 344, bx, 920);
      g.fillStyle(0x0b1c2e, 1);
      g.fillCircle(bx + 150, 460, 22);
      g.lineStyle(4, 0xb4833e, 0.8);
      g.strokeCircle(bx + 150, 460, 22);
      g.lineStyle(2, 0x334155, 0.45);
    }

    g.lineStyle(3, 0x92653b, 0.9);
    g.lineBetween(SHIP_MAP.walkableMinX, 274, SHIP_MAP.walkableMaxX, 274);
    for (let rx = SHIP_MAP.walkableMinX; rx <= SHIP_MAP.walkableMaxX; rx += 60) {
      g.lineBetween(rx, 274, rx, 320);
    }

    for (const wall of SHIP_MAP.walls) {
      if (wall.kind === 'hull') {
        g.fillStyle(0x2d3748, 1);
        g.fillRect(wall.x, wall.y, wall.w, wall.h);
        g.lineStyle(2, 0x64748b, 0.9);
        g.strokeRect(wall.x, wall.y, wall.w, wall.h);
      } else {
        g.fillStyle(0x5c3d24, 1);
        g.fillRect(wall.x, wall.y, wall.w, wall.h);
        g.fillStyle(0x7c5332, 1);
        g.fillRect(wall.x, wall.y, wall.w, 6);
        g.lineStyle(1, 0x3a2413, 0.9);
        g.strokeRect(wall.x, wall.y, wall.w, wall.h);
      }
    }

    for (const room of SHIP_MAP.rooms) {
      this.add
        .text(room.x, room.y, room.nameAr, {
          fontFamily: 'Cairo, sans-serif',
          fontSize: '18px',
          fontStyle: 'bold',
          color: '#cbd5e1',
          backgroundColor: 'rgba(8, 18, 30, 0.55)',
          padding: { x: 10, y: 4 },
        })
        .setOrigin(0.5)
        .setDepth(5)
        .setAlpha(0.75);
    }
  }

  private drawLadders(): void {
    const g = this.add.graphics().setDepth(6);
    for (const ladder of SHIP_MAP.ladders) {
      const leftX = ladder.x - 16;
      const rightX = ladder.x + 16;
      g.lineStyle(5, 0xd9a959, 1);
      g.lineBetween(leftX, ladder.topY - 6, leftX, ladder.bottomY);
      g.lineBetween(rightX, ladder.topY - 6, rightX, ladder.bottomY);
      g.lineStyle(3, 0xfde68a, 0.9);
      for (let ry = ladder.topY + 14; ry < ladder.bottomY; ry += 22) {
        g.lineBetween(leftX, ry, rightX, ry);
      }
    }
  }

  private drawVents(): void {
    const g = this.add.graphics().setDepth(6);
    for (const vent of SHIP_MAP.vents) {
      g.fillStyle(0x0f172a, 1);
      g.fillRoundedRect(vent.x - 20, vent.y - 12, 40, 24, 4);
      g.lineStyle(2, 0x475569, 1);
      g.strokeRoundedRect(vent.x - 20, vent.y - 12, 40, 24, 4);
      for (let sx = -12; sx <= 12; sx += 8) {
        g.lineBetween(vent.x + sx, vent.y - 8, vent.x + sx, vent.y + 8);
      }
    }
  }

  private drawTaskSpots(): void {
    for (const spot of SHIP_MAP.task_spots) {
      this.add
        .rectangle(spot.x, spot.y - 26, 36, 48, 0x1e3a5f, 0.9)
        .setStrokeStyle(2, 0x38bdf8, 0.6)
        .setDepth(7);

      const dot = this.add.circle(spot.x, spot.y - 44, 6, 0x38bdf8, 0.85).setDepth(8);
      this.taskMarkers.set(spot.id, dot);

      this.add
        .text(spot.x, spot.y - 62, spot.nameAr, {
          fontFamily: 'Cairo, sans-serif',
          fontSize: '12px',
          color: '#e2e8f0',
          backgroundColor: 'rgba(7, 17, 29, 0.72)',
          padding: { x: 5, y: 2 },
        })
        .setOrigin(0.5, 1)
        .setDepth(8);
    }
  }

  setPrivateData(priv: PrivatePlayerData | null): void {
    this.assignedPendingIds.clear();
    this.assignedCompletedIds.clear();
    this.localRole = priv?.role ?? 'crew';
    if (!priv) return;
    for (const item of priv.tasks) {
      if (item.status === 'completed') this.assignedCompletedIds.add(item.taskId);
      else this.assignedPendingIds.add(item.taskId);
    }
  }

  syncRoom(room: RoomState | null, localPlayerId: string | null): void {
    this.localPlayerId = localPlayerId;
    if (!this.scene || !this.sys.isActive()) {
      this.pendingRoom = room;
      return;
    }

    if (!room) {
      this.cameras.main.stopFollow();
      this.players.forEach((vp) => vp.container.destroy());
      this.players.clear();
      this.activeNearTaskId = null;
      return;
    }

    this.floodLevel = room.floodLevel;
    const isBoss =
      room.phase === GamePhase.BOSS_INTRO || room.phase === GamePhase.BOSS_FIGHT;
    if (isBoss && !this.bossVisible) {
      this.cameras.main.shake(900, 0.012);
    }
    this.bossVisible = isBoss;
    this.bossState = room.boss;
    this.octopusSprite?.setVisible(isBoss);
    if (!isBoss) {
      this.cameras.main.setRotation(0);
    }
    const validIds = new Set(room.players.map((p) => p.id));

    for (const [id, vp] of this.players.entries()) {
      if (!validIds.has(id)) {
        vp.container.destroy();
        this.players.delete(id);
      }
    }

    for (const p of room.players) {
      if (!this.players.has(p.id)) {
        this.createVisualPlayer(p);
      }
    }

    if (localPlayerId) {
      const localVp = this.players.get(localPlayerId);
      if (localVp) {
        this.cameras.main.startFollow(localVp.container, true, 0.12, 0.12);
      }
    }
  }

  private createVisualPlayer(p: PlayerState): void {
    const sprite = this.add
      .image(0, 0, 'sailor')
      .setOrigin(0.5, 1)
      .setDisplaySize(38, 62);

    const tintColor = Phaser.Display.Color.HexStringToColor(p.color).color;
    sprite.setTint(tintColor);

    const label = this.add
      .text(0, -68, p.name, {
        fontFamily: 'Cairo, sans-serif',
        fontSize: '13px',
        fontStyle: 'bold',
        color: '#ffffff',
        backgroundColor: 'rgba(7, 17, 29, 0.78)',
        padding: { x: 6, y: 2 },
      })
      .setOrigin(0.5, 1);

    // Same "working" animation badge for both Crew and Saboteur fake tasks
    const workingBadge = this.add
      .text(0, -94, '⚙️ يعمل...', {
        fontFamily: 'Cairo, sans-serif',
        fontSize: '12px',
        fontStyle: 'bold',
        color: '#fde68a',
        backgroundColor: 'rgba(15, 23, 42, 0.88)',
        padding: { x: 6, y: 2 },
      })
      .setOrigin(0.5, 1)
      .setVisible(false);

    const container = this.add
      .container(p.x, p.y, [sprite, label, workingBadge])
      .setDepth(20);

    this.players.set(p.id, {
      id: p.id,
      container,
      sprite,
      label,
      workingBadge,
      targetX: p.x,
      targetY: p.y,
      vx: p.vx,
      vy: p.vy,
      facing: p.facing,
      onLadder: p.onLadder,
      workingTaskId: p.workingTaskId,
      isSpectator: p.isSpectator,
      color: p.color,
      connected: p.connected,
    });
  }

  applySnapshot(snapshot: WorldSnapshot): void {
    if (snapshot.integrity < this.integrity - 3) {
      this.cameras.main.shake(320, 0.008);
    }
    this.integrity = snapshot.integrity;
    this.floodLevel = snapshot.floodLevel;
    this.blackoutActive = snapshot.blackoutActive;
    this.sabotagedIds = new Set(snapshot.sabotagedTaskIds);
    this.bossState = snapshot.boss;
    this.bossVisible =
      snapshot.phase === GamePhase.BOSS_INTRO || snapshot.phase === GamePhase.BOSS_FIGHT;
    this.octopusSprite?.setVisible(this.bossVisible);

    for (const sp of snapshot.players) {
      const vp = this.players.get(sp.id);
      if (!vp) continue;
      vp.targetX = sp.x;
      vp.targetY = sp.y;
      vp.vx = sp.vx;
      vp.vy = sp.vy;
      vp.facing = sp.facing;
      vp.onLadder = sp.onLadder;
      vp.workingTaskId = sp.workingTaskId;
      vp.isSpectator = sp.isSpectator;
      vp.connected = sp.connected;

      if (sp.id === this.localPlayerId) {
        this.activeNearTaskId = sp.nearTaskId;
        this.onLocalTelemetry?.({
          deck: sp.deck,
          nearTaskId: sp.nearTaskId,
          nearVentId: sp.nearVentId,
        });
      }
    }
  }

  update(_time: number, delta: number): void {
    const dt = delta / 1000;
    this.wavePhase += dt * 2.4;

    const lerpAlpha = Math.min(1, dt * 15);
    for (const vp of this.players.values()) {
      const dist = Math.hypot(vp.targetX - vp.container.x, vp.targetY - vp.container.y);
      if (dist > 180) {
        vp.container.x = vp.targetX;
        vp.container.y = vp.targetY;
      } else {
        vp.container.x += (vp.targetX - vp.container.x) * lerpAlpha;
        vp.container.y += (vp.targetY - vp.container.y) * lerpAlpha;
      }
      vp.sprite.setFlipX(vp.facing === 'left');
      vp.container.setAlpha(vp.isSpectator ? 0.35 : vp.connected ? 1 : 0.45);

      const working = vp.workingTaskId !== null;
      vp.workingBadge.setVisible(working);
      if (working) {
        vp.workingBadge.y = -94 - Math.sin(this.wavePhase * 3.5) * 3;
      }

      const speed = Math.hypot(vp.vx, vp.vy);
      if (vp.onLadder && Math.abs(vp.vy) > 8) {
        vp.sprite.y = -Math.abs(Math.sin(this.wavePhase * 5)) * 2.5;
        vp.sprite.setRotation(Math.sin(this.wavePhase * 5) * 0.07);
      } else if (speed > 12) {
        vp.sprite.y = -Math.abs(Math.sin(this.wavePhase * 4.5)) * 4;
        vp.sprite.setRotation(Math.sin(this.wavePhase * 4.5) * 0.05);
      } else {
        vp.sprite.y = 0;
        vp.sprite.setRotation(0);
      }
    }

    // Highlight sabotaged tasks in pulsing crimson, assigned in amber, completed in green
    for (const [taskId, dot] of this.taskMarkers.entries()) {
      if (this.sabotagedIds.has(taskId)) {
        dot.setFillStyle(0xef4444, 1);
        dot.setScale(1.6 + Math.sin(this.wavePhase * 5) * 0.35);
      } else if (this.assignedCompletedIds.has(taskId)) {
        dot.setFillStyle(0x22c55e, 1);
        dot.setScale(1.1);
      } else if (this.assignedPendingIds.has(taskId)) {
        const isNear = taskId === this.activeNearTaskId;
        dot.setFillStyle(0xf59e0b, 1);
        dot.setScale((isNear ? 1.55 : 1.25) + Math.sin(this.wavePhase * 3.5) * 0.25);
      } else {
        dot.setFillStyle(0x38bdf8, 0.4);
        dot.setScale(0.85);
      }
    }

    this.renderBoss();
    this.renderFlood(dt);
    this.renderStormAndDanger(dt);
    this.renderBlackout();
    this.renderMinimap();
  }

  private renderStormAndDanger(dt: number): void {
    this.stormGraphics.clear();
    const w = this.scale.width;
    const h = this.scale.height;

    // Gradual ship tilt as integrity drops (combined with boss tilt)
    const dangerRatio = Math.max(0, (100 - this.integrity) / 100);
    const passiveTilt = Math.sin(this.wavePhase * 0.7) * dangerRatio * 0.028;
    const bossTilt = this.bossVisible && this.bossState ? this.bossState.shipTilt * 0.055 : 0;
    this.cameras.main.setRotation(passiveTilt + bossTilt);

    // Rain streaks
    this.stormGraphics.lineStyle(1.2, 0x93c5fd, 0.22);
    for (const r of this.rainDrops) {
      r.x -= r.speed * 0.25 * dt;
      r.y += r.speed * dt;
      if (r.y > h) {
        r.y = -20;
        r.x = Math.random() * (w + 180);
      }
      this.stormGraphics.lineBetween(r.x, r.y, r.x - r.len * 0.25, r.y + r.len);
    }

    // Periodic distant lightning flash
    this.nextLightningAt -= dt * 1000;
    if (this.nextLightningAt <= 0) {
      this.lightningAlpha = 0.24;
      this.nextLightningAt = 9000 + Math.random() * 11000;
    }
    if (this.lightningAlpha > 0.005) {
      this.stormGraphics.fillStyle(0xe0f2fe, this.lightningAlpha);
      this.stormGraphics.fillRect(0, 0, w, h);
      this.lightningAlpha = Math.max(0, this.lightningAlpha - dt * 1.4);
    }

    // Red emergency lighting pulse when integrity <= 35%
    if (this.integrity <= 35) {
      const pulse = 0.1 + Math.abs(Math.sin(this.wavePhase * 2.5)) * 0.14;
      this.stormGraphics.fillStyle(0xdc2626, pulse);
      this.stormGraphics.fillRect(0, 0, w, h);
    }
  }

  private renderBoss(): void {
    this.bossGraphics.clear();
    if (!this.bossVisible || !this.bossState) {
      return;
    }

    // Looming Octopus head bobbing behind the upper deck
    this.octopusSprite.y = 148 + Math.sin(this.wavePhase * 1.4) * 14;

    // Draw the 3 active tentacles reaching onto their target decks
    for (const t of this.bossState.tentacles) {
      if (t.severed) continue;
      const deckY = SHIP_MAP.deckFloors[t.deck];
      const sway = Math.sin(this.wavePhase * 2.2 + t.id * 2) * 18;
      const pinned = t.pinnedBy.length >= this.bossState.pinsRequired;

      this.bossGraphics.lineStyle(18, pinned ? 0xf59e0b : 0x9f1239, 0.92);
      this.bossGraphics.beginPath();
      this.bossGraphics.moveTo(t.x + sway * 1.4, deckY + 130);
      this.bossGraphics.lineTo(t.x + sway * 0.5, deckY - 35);
      this.bossGraphics.lineTo(t.x, deckY - 90);
      this.bossGraphics.strokePath();

      // Suction cup highlights
      this.bossGraphics.fillStyle(0xfda4af, 0.85);
      this.bossGraphics.fillCircle(t.x + sway * 0.3, deckY - 30, 4);
      this.bossGraphics.fillCircle(t.x, deckY - 65, 4);
    }
  }

  private renderBlackout(): void {
    this.blackoutGraphics.clear();
    if (!this.blackoutActive) return;
    // Saboteur sees with only a faint blue tint; Crew gets heavy blackout darkness
    const w = this.scale.width;
    const h = this.scale.height;
    if (this.localRole === 'saboteur') {
      this.blackoutGraphics.fillStyle(0x020617, 0.22);
      this.blackoutGraphics.fillRect(0, 0, w, h);
    } else {
      this.blackoutGraphics.fillStyle(0x020617, 0.84);
      this.blackoutGraphics.fillRect(0, 0, w, h);
    }
  }

  private renderFlood(dt: number): void {
    this.floodGraphics.clear();
    if (this.floodLevel <= 0.01) return;

    const maxWaterY = SHIP_MAP.deckFloors[2];
    const minWaterY = SHIP_MAP.deckFloors[0];
    const surfaceY = maxWaterY - this.floodLevel * (maxWaterY - minWaterY);
    const waterH = maxWaterY - surfaceY;
    if (waterH <= 0) return;

    this.floodGraphics.fillStyle(0x0284c7, 0.3);
    this.floodGraphics.fillRect(
      SHIP_MAP.walkableMinX,
      surfaceY,
      SHIP_MAP.walkableMaxX - SHIP_MAP.walkableMinX,
      waterH
    );

    // Rising water bubbles inside flooded zone
    this.floodGraphics.lineStyle(1.5, 0xbae6fd, 0.7);
    for (const b of this.bubbles) {
      b.y -= b.speed * dt;
      b.x += Math.sin(this.wavePhase + b.wobble) * 8 * dt;
      if (b.y < surfaceY + 6) {
        b.y = maxWaterY - 4;
        b.x =
          SHIP_MAP.walkableMinX +
          Math.random() * (SHIP_MAP.walkableMaxX - SHIP_MAP.walkableMinX);
      }
      if (b.y <= maxWaterY && b.y >= surfaceY + 4) {
        this.floodGraphics.strokeCircle(b.x, b.y, b.r);
      }
    }

    // Animated wave crest
    this.floodGraphics.lineStyle(3, 0x7dd3fc, 0.75);
    this.floodGraphics.beginPath();
    for (let wx = SHIP_MAP.walkableMinX; wx <= SHIP_MAP.walkableMaxX; wx += 40) {
      const wy = surfaceY + Math.sin(wx * 0.02 + this.wavePhase) * 3.5;
      if (wx === SHIP_MAP.walkableMinX) this.floodGraphics.moveTo(wx, wy);
      else this.floodGraphics.lineTo(wx, wy);
    }
    this.floodGraphics.strokePath();
  }

  private renderMinimap(): void {
    this.minimapGraphics.clear();
    if (this.players.size === 0) return;

    const mmW = 196;
    const mmH = 84;
    const x0 = 14;
    const y0 = 66;
    const scaleX = mmW / SHIP_MAP.width;
    const scaleY = mmH / SHIP_MAP.height;

    this.minimapGraphics.fillStyle(0x07111d, 0.84);
    this.minimapGraphics.fillRoundedRect(x0, y0, mmW, mmH, 8);
    this.minimapGraphics.lineStyle(1.5, 0xd9a959, 0.55);
    this.minimapGraphics.strokeRoundedRect(x0, y0, mmW, mmH, 8);

    this.minimapGraphics.lineStyle(1.5, 0x94a3b8, 0.5);
    for (const fy of SHIP_MAP.deckFloors) {
      this.minimapGraphics.lineBetween(
        x0 + SHIP_MAP.walkableMinX * scaleX,
        y0 + fy * scaleY,
        x0 + SHIP_MAP.walkableMaxX * scaleX,
        y0 + fy * scaleY
      );
    }

    this.minimapGraphics.lineStyle(1.5, 0xfde68a, 0.7);
    for (const l of SHIP_MAP.ladders) {
      this.minimapGraphics.lineBetween(
        x0 + l.x * scaleX,
        y0 + l.topY * scaleY,
        x0 + l.x * scaleX,
        y0 + l.bottomY * scaleY
      );
    }

    // Assigned pending task dots on minimap (amber)
    for (const taskId of this.assignedPendingIds) {
      const spot = SHIP_MAP.task_spots.find((s) => s.id === taskId);
      if (!spot) continue;
      this.minimapGraphics.fillStyle(0xf59e0b, 1);
      this.minimapGraphics.fillRect(x0 + spot.x * scaleX - 2.5, y0 + (spot.y - 16) * scaleY - 2.5, 5, 5);
    }

    // Sabotaged task markers on minimap (red)
    for (const taskId of this.sabotagedIds) {
      const spot = SHIP_MAP.task_spots.find((s) => s.id === taskId);
      if (!spot) continue;
      this.minimapGraphics.fillStyle(0xef4444, 1);
      this.minimapGraphics.fillRect(x0 + spot.x * scaleX - 3, y0 + (spot.y - 16) * scaleY - 3, 6, 6);
    }

    // Player dots
    for (const vp of this.players.values()) {
      const col = Phaser.Display.Color.HexStringToColor(vp.color).color;
      const px = x0 + vp.container.x * scaleX;
      const py = y0 + (vp.container.y - 20) * scaleY;
      this.minimapGraphics.fillStyle(col, 1);
      this.minimapGraphics.fillCircle(px, py, vp.id === this.localPlayerId ? 4.5 : 3.2);
      if (vp.id === this.localPlayerId) {
        this.minimapGraphics.lineStyle(1.5, 0xffffff, 1);
        this.minimapGraphics.strokeCircle(px, py, 5.5);
      }
    }
  }
}
