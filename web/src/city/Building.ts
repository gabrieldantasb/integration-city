import { Container, Rectangle, Sprite, TilingSprite } from 'pixi.js';
import type { App, NormalizedStatus } from '@integration-city/shared';
import type { Lot } from './layout';
import { hashString, type ThemeMode } from './palette';
import {
  BASE_H,
  FLOOR_H,
  ROOF_H,
  TIERS,
  WINDOW_H,
  WINDOW_W,
  type TextureSet,
} from './textures';

interface WindowSprite {
  sprite: Sprite;
  floor: number;
  col: number;
  /** 0..1 stable roll for twinkle/stagger decisions */
  roll: number;
  /** ms delay before this window reacts to a status change */
  switchDelay: number;
}

type WindowLook = 'lit' | 'dark' | 'glass' | 'shutter';

/**
 * One app rendered as a building: base + tiled wall shaft + roof, with a
 * grid of window sprites whose lighting encodes app status. Origin sits at
 * the building's bottom-left corner on the street baseline.
 */
export class Building extends Container {
  readonly appId: string;
  readonly lot: Lot;

  private windows: WindowSprite[] = [];
  private shaft!: TilingSprite;
  private baseSprite!: Sprite;
  private roofSprite!: Sprite;
  private glowSprite!: Sprite;
  private beacon!: Sprite;
  private status: NormalizedStatus = 'unknown';
  private litFraction = 1;
  private statusChangedAt = 0;
  private elapsed = 0;

  constructor(
    lot: Lot,
    app: App,
    private textures: TextureSet,
    private mode: ThemeMode,
  ) {
    super();
    this.appId = app.id;
    this.lot = lot;
    this.position.set(lot.x, lot.baseline);
    this.build();
    this.applyStatus(app, true);

    const height = BASE_H + lot.floors * FLOOR_H + ROOF_H;
    this.eventMode = 'static';
    this.cursor = 'pointer';
    this.hitArea = new Rectangle(0, -height, lot.width, height);
  }

  private build() {
    const { lot } = this;
    const spec = TIERS[lot.tier];
    const shaftH = lot.floors * FLOOR_H;

    // Glow behind everything (night ambience; tinted by status)
    this.glowSprite = new Sprite(this.textures.glow);
    this.glowSprite.anchor.set(0.5);
    this.glowSprite.position.set(lot.width / 2, -(BASE_H + shaftH / 2));
    this.glowSprite.width = lot.width * 2.6;
    this.glowSprite.height = shaftH + BASE_H * 3;
    this.glowSprite.blendMode = 'add';
    this.addChild(this.glowSprite);

    this.baseSprite = new Sprite(this.textures.base[lot.tier][lot.variant % this.textures.base[lot.tier].length]);
    this.baseSprite.position.set(0, -BASE_H);
    this.addChild(this.baseSprite);

    this.shaft = new TilingSprite({
      texture: this.textures.wallSlice[lot.tier][lot.variant % this.textures.wallSlice[lot.tier].length]!,
      width: lot.width,
      height: shaftH,
    });
    this.shaft.position.set(0, -(BASE_H + shaftH));
    this.addChild(this.shaft);

    this.roofSprite = new Sprite(this.textures.roof[lot.tier][lot.neonIdx % this.textures.roof[lot.tier].length]);
    this.roofSprite.position.set(0, -(BASE_H + shaftH + ROOF_H));
    this.addChild(this.roofSprite);

    this.beacon = new Sprite(this.textures.beacon);
    this.beacon.anchor.set(0.5, 1);
    this.beacon.position.set(lot.width / 2, -(BASE_H + shaftH + ROOF_H));
    this.beacon.visible = false;
    this.addChild(this.beacon);

    // Window grid on the shaft
    const cols = spec.windowCols;
    const usable = lot.width - 3; // keep off the shaded right edge
    const spacing = (usable - cols * WINDOW_W) / (cols + 1);
    const seed = hashString(this.appId);
    for (let f = 0; f < lot.floors; f++) {
      for (let c = 0; c < cols; c++) {
        const sprite = new Sprite(this.textures.windowDark);
        const x = Math.round(spacing + c * (WINDOW_W + spacing));
        const y = -(BASE_H + (f + 1) * FLOOR_H) + Math.floor((FLOOR_H - 1 - WINDOW_H) / 2);
        sprite.position.set(x, y);
        const roll = ((seed >>> ((f * cols + c) % 24)) % 97) / 97;
        this.windows.push({
          sprite,
          floor: f,
          col: c,
          roll,
          switchDelay: roll * 900,
        });
        this.addChild(sprite);
      }
    }
  }

  applyStatus(app: App, initial = false) {
    const previous = this.status;
    this.status = app.status;
    const total = Math.max(1, app.replicas.count);
    const started = app.replicas.states.filter((s) => s === 'started').length;
    this.litFraction = app.status === 'partial' ? Math.max(0.15, started / total) : 1;
    if (!initial && previous !== this.status) {
      this.statusChangedAt = this.elapsed;
    }

    const scaffold = this.status === 'undeployed';
    this.shaft.texture = scaffold
      ? this.textures.scaffoldSlice[this.lot.tier]
      : this.status === 'stopped' && this.mode === 'day'
        ? this.textures.stoppedSlice[this.lot.tier]
        : this.textures.wallSlice[this.lot.tier][this.lot.variant % this.textures.wallSlice[this.lot.tier].length]!;
    for (const w of this.windows) w.sprite.visible = !scaffold;
    this.roofSprite.visible = !scaffold;
  }

  /** Steady-state look for a window under the current status. */
  private targetLook(w: WindowSprite): WindowLook {
    const night = this.mode === 'night';
    switch (this.status) {
      case 'running':
        if (night) return w.roll < 0.88 ? 'lit' : 'dark';
        return 'glass';
      case 'partial': {
        const floorFrac = 1 - w.floor / this.lot.floors; // bottom floors first
        const on = floorFrac <= this.litFraction + 0.001;
        if (night) return on ? 'lit' : 'dark';
        return on ? 'glass' : 'shutter';
      }
      case 'stopped':
        return night ? 'dark' : 'shutter';
      case 'failed':
        return night ? 'dark' : 'shutter';
      case 'starting':
        return 'dark'; // animated in update()
      case 'undeployed':
        return 'dark';
      default:
        return night ? 'dark' : 'glass';
    }
  }

  private lookTexture(look: WindowLook) {
    switch (look) {
      case 'lit':
        return this.textures.windowLit;
      case 'glass':
        return this.textures.windowGlass;
      case 'shutter':
        return this.textures.windowShutter;
      default:
        return this.textures.windowDark;
    }
  }

  get currentStatus(): NormalizedStatus {
    return this.status;
  }

  setTheme(mode: ThemeMode, textures: TextureSet) {
    this.mode = mode;
    this.textures = textures;
    // Re-trigger the per-window stagger so lights turn on/off one by one
    // as the city crosses into night/day instead of hard-cutting
    this.statusChangedAt = this.elapsed;
    const v = this.lot.variant;
    this.baseSprite.texture = textures.base[this.lot.tier][v % textures.base[this.lot.tier].length]!;
    this.roofSprite.texture = textures.roof[this.lot.tier][this.lot.neonIdx % textures.roof[this.lot.tier].length]!;
    this.glowSprite.texture = textures.glow;
    this.beacon.texture = textures.beacon;
    // Re-resolve shaft (also handles stopped/day greying)
    this.shaft.texture =
      this.status === 'undeployed'
        ? textures.scaffoldSlice[this.lot.tier]
        : this.status === 'stopped' && mode === 'day'
          ? textures.stoppedSlice[this.lot.tier]
          : textures.wallSlice[this.lot.tier][v % textures.wallSlice[this.lot.tier].length]!;
  }

  /** Per-frame animation. elapsed in ms. */
  update(elapsed: number) {
    this.elapsed = elapsed;
    const night = this.mode === 'night';
    const sinceChange = elapsed - this.statusChangedAt;

    // Windows
    if (this.status === 'starting') {
      // Powering up: windows sweep on floor-by-floor, then reset — a
      // "booting" loop that reads in both themes.
      const period = 2400;
      const progress = ((elapsed + this.lot.variant * 331) % period) / period;
      const litFloors = progress * (this.lot.floors + 2);
      for (const w of this.windows) {
        const on = w.floor < litFloors && w.roll < 0.92;
        w.sprite.texture = on ? this.textures.windowLit : this.lookTexture(night ? 'dark' : 'glass');
      }
    } else {
      for (const w of this.windows) {
        let look = this.targetLook(w);
        // Staggered switch after a status change: windows flip one by one
        if (sinceChange < w.switchDelay) {
          look = look === 'lit' ? 'dark' : look === 'dark' && night ? 'lit' : look;
        }
        // Slow twinkle for running buildings at night
        if (this.status === 'running' && night && look === 'lit') {
          const phase = Math.floor(elapsed / 1400 + w.roll * 19);
          if ((phase * 2654435761 + Math.floor(w.roll * 97)) % 41 === 0) look = 'dark';
        }
        w.sprite.texture = this.lookTexture(look);
      }
    }

    // Glow + beacon
    if (this.status === 'failed') {
      const pulse = 0.5 + 0.5 * Math.sin(elapsed / 180);
      this.glowSprite.visible = true;
      this.glowSprite.tint = 0xff3355;
      this.glowSprite.alpha = night ? 0.35 + 0.3 * pulse : 0.2 + 0.2 * pulse;
      this.beacon.visible = pulse > 0.5;
      this.beacon.tint = 0xff3355;
    } else if (this.status === 'running' && night) {
      this.glowSprite.visible = true;
      this.glowSprite.tint = 0xffcf88;
      this.glowSprite.alpha = 0.18;
      this.beacon.visible = this.lot.floors >= 16 && Math.sin(elapsed / 700 + this.lot.variant) > 0.6;
      this.beacon.tint = 0xff5566;
    } else if (this.status === 'starting') {
      this.glowSprite.visible = night;
      this.glowSprite.tint = 0xffd97a;
      this.glowSprite.alpha = 0.1 + 0.08 * Math.sin(elapsed / 240);
      this.beacon.visible = Math.sin(elapsed / 300) > 0;
      this.beacon.tint = 0xffd97a;
    } else {
      this.glowSprite.visible = false;
      this.beacon.visible = false;
    }

    // Undeployed buildings sit dim
    this.alpha = this.status === 'undeployed' ? 0.8 : 1;
  }
}
