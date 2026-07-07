import { Texture } from 'pixi.js';
import type { CityPalette } from './palette';

/**
 * Procedural pixel-art texture factory. Everything is drawn at native pixel
 * scale on offscreen canvases (1 canvas px = 1 world unit); the camera zooms
 * with nearest-neighbor scaling so pixels stay crisp.
 */

export interface TierSpec {
  /** Facade width in px */
  width: number;
  /** Window columns */
  windowCols: number;
}

/** Building size tiers by total vCores (plan §4). */
export const TIERS: Record<'house' | 'mid' | 'tower' | 'sky', TierSpec> = {
  house: { width: 22, windowCols: 2 },
  mid: { width: 30, windowCols: 3 },
  tower: { width: 38, windowCols: 4 },
  sky: { width: 46, windowCols: 5 },
};

export type TierName = keyof typeof TIERS;

export function tierFor(totalVCores: number): TierName {
  if (totalVCores <= 0.5) return 'house';
  if (totalVCores <= 2) return 'mid';
  if (totalVCores <= 6) return 'tower';
  return 'sky';
}

export function floorsFor(totalVCores: number): number {
  return Math.max(2, Math.min(24, 2 + Math.round(totalVCores * 3)));
}

export const FLOOR_H = 10;
export const BASE_H = 12;
export const ROOF_H = 6;

export const WINDOW_W = 4;
export const WINDOW_H = 5;

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  ctx.imageSmoothingEnabled = false;
  return [canvas, ctx];
}

function toTexture(canvas: HTMLCanvasElement): Texture {
  const texture = Texture.from(canvas);
  texture.source.scaleMode = 'nearest';
  return texture;
}

export interface TextureSet {
  /** [tier][variant] wall slice, one floor tall, tiled vertically */
  wallSlice: Record<TierName, Texture[]>;
  /** [tier][variant] stopped/greyed wall slice */
  stoppedSlice: Record<TierName, Texture>;
  /** [tier] scaffolding slice for undeployed buildings */
  scaffoldSlice: Record<TierName, Texture>;
  /** [tier][variant] base (ground floor with door) */
  base: Record<TierName, Texture[]>;
  /** [tier][neonIdx] roof with neon edge */
  roof: Record<TierName, Texture[]>;
  windowLit: Texture;
  windowDark: Texture;
  windowGlass: Texture;
  windowShutter: Texture;
  /** Soft radial glow, additive-blended behind lit windows at night */
  glow: Texture;
  road: Texture;
  sidewalk: Texture;
  ground: Texture;
  streetlight: Texture;
  person: Texture[];
  personAlt: Texture[];
  car: Texture[];
  carLeft: Texture[];
  beacon: Texture;
  destroy(): void;
}

export function buildTextures(p: CityPalette, mode: 'day' | 'night'): TextureSet {
  const all: Texture[] = [];
  const track = (t: Texture) => {
    all.push(t);
    return t;
  };

  // ---- windows ----
  const win = (fill: string, core?: string, lines?: string) => {
    const [c, ctx] = makeCanvas(WINDOW_W, WINDOW_H);
    ctx.fillStyle = fill;
    ctx.fillRect(0, 0, WINDOW_W, WINDOW_H);
    if (core) {
      ctx.fillStyle = core;
      ctx.fillRect(1, 1, WINDOW_W - 2, 2);
    }
    if (lines) {
      ctx.fillStyle = lines;
      ctx.fillRect(0, 1, WINDOW_W, 1);
      ctx.fillRect(0, 3, WINDOW_W, 1);
    }
    return track(toTexture(c));
  };
  const windowLit = win(p.windowLit, p.windowLitCore);
  const windowDark = win(p.windowDark);
  const windowGlass = win(p.windowGlass, mode === 'day' ? '#ffffff55' : undefined);
  const windowShutter = win(p.windowShutter, undefined, p.stoppedShade);

  // ---- glow (radial, drawn large and scaled down for softness) ----
  const glowSize = 32;
  const [gc, gctx] = makeCanvas(glowSize, glowSize);
  const grad = gctx.createRadialGradient(16, 16, 1, 16, 16, 16);
  grad.addColorStop(0, 'rgba(255, 220, 140, 0.55)');
  grad.addColorStop(1, 'rgba(255, 220, 140, 0)');
  gctx.fillStyle = grad;
  gctx.fillRect(0, 0, glowSize, glowSize);
  const glow = track(toTexture(gc));

  // ---- building pieces per tier ----
  const wallSlice = {} as Record<TierName, Texture[]>;
  const stoppedSlice = {} as Record<TierName, Texture>;
  const scaffoldSlice = {} as Record<TierName, Texture>;
  const base = {} as Record<TierName, Texture[]>;
  const roof = {} as Record<TierName, Texture[]>;

  for (const tier of Object.keys(TIERS) as TierName[]) {
    const { width } = TIERS[tier];

    const slice = (wall: string, shade: string) => {
      const [c, ctx] = makeCanvas(width, FLOOR_H);
      ctx.fillStyle = wall;
      ctx.fillRect(0, 0, width, FLOOR_H);
      // right-edge shading + floor separator for depth
      ctx.fillStyle = shade;
      ctx.fillRect(width - 3, 0, 3, FLOOR_H);
      ctx.fillRect(0, FLOOR_H - 1, width, 1);
      return toTexture(c);
    };

    wallSlice[tier] = p.walls.map((w, i) => track(slice(w, p.wallShade[i] ?? w)));
    stoppedSlice[tier] = track(slice(p.stoppedWall, p.stoppedShade));

    // scaffolding: crosshatch beams on dark fill
    {
      const [c, ctx] = makeCanvas(width, FLOOR_H);
      ctx.fillStyle = p.scaffold;
      ctx.fillRect(0, 0, width, FLOOR_H);
      ctx.fillStyle = p.scaffoldBeam;
      ctx.fillRect(0, 0, width, 1);
      ctx.fillRect(0, FLOOR_H - 1, width, 1);
      for (let x = 0; x < width; x += 6) {
        ctx.fillRect(x, 0, 1, FLOOR_H);
        for (let d = 0; d < Math.min(6, width - x); d++) {
          const y = FLOOR_H - 1 - Math.floor((d / 6) * FLOOR_H);
          ctx.fillRect(x + d, y, 1, 1);
        }
      }
      scaffoldSlice[tier] = track(toTexture(c));
    }

    base[tier] = p.walls.map((w, i) => {
      const [c, ctx] = makeCanvas(width, BASE_H);
      ctx.fillStyle = w;
      ctx.fillRect(0, 0, width, BASE_H);
      ctx.fillStyle = p.wallShade[i] ?? w;
      ctx.fillRect(width - 3, 0, 3, BASE_H);
      ctx.fillStyle = p.base;
      ctx.fillRect(0, BASE_H - 2, width, 2);
      // door
      ctx.fillStyle = p.door;
      const doorW = 6;
      ctx.fillRect(Math.floor(width / 2 - doorW / 2), BASE_H - 10, doorW, 8);
      return track(toTexture(c));
    });

    roof[tier] = p.neon.map((neonColor) => {
      const [c, ctx] = makeCanvas(width, ROOF_H);
      ctx.fillStyle = p.roof;
      ctx.fillRect(1, 2, width - 2, ROOF_H - 2);
      ctx.fillStyle = p.roofEdge;
      ctx.fillRect(1, 2, width - 2, 1);
      // neon lip along the roof edge
      ctx.fillStyle = neonColor;
      ctx.fillRect(0, 3, 2, 1);
      ctx.fillRect(width - 2, 3, 2, 1);
      ctx.fillRect(2, 1, width - 4, 1);
      return track(toTexture(c));
    });
  }

  // ---- ground tiles ----
  const tile = (w: number, h: number, draw: (ctx: CanvasRenderingContext2D) => void) => {
    const [c, ctx] = makeCanvas(w, h);
    draw(ctx);
    return track(toTexture(c));
  };

  const road = tile(24, 14, (ctx) => {
    ctx.fillStyle = p.road;
    ctx.fillRect(0, 0, 24, 14);
    ctx.fillStyle = p.roadLine;
    ctx.fillRect(2, 6, 8, 1); // dashed center line
  });

  const sidewalk = tile(12, 6, (ctx) => {
    ctx.fillStyle = p.sidewalk;
    ctx.fillRect(0, 0, 12, 6);
    ctx.fillStyle = p.sidewalkEdge;
    ctx.fillRect(0, 0, 12, 1);
    ctx.fillRect(11, 0, 1, 6);
  });

  const ground = tile(16, 16, (ctx) => {
    ctx.fillStyle = p.ground;
    ctx.fillRect(0, 0, 16, 16);
  });

  const streetlight = tile(3, 18, (ctx) => {
    ctx.fillStyle = p.roofEdge;
    ctx.fillRect(1, 2, 1, 16);
    ctx.fillStyle = p.streetlight;
    ctx.fillRect(0, 0, 3, 2);
  });

  // ---- people (2 frames for a tiny walk cycle) ----
  const person = p.person.map((color) =>
    tile(3, 7, (ctx) => {
      ctx.fillStyle = color;
      ctx.fillRect(1, 0, 1, 1); // head
      ctx.fillRect(0, 1, 3, 3); // body
      ctx.fillRect(0, 4, 1, 3); // legs apart
      ctx.fillRect(2, 4, 1, 3);
    }),
  );
  const personAlt = p.person.map((color) =>
    tile(3, 7, (ctx) => {
      ctx.fillStyle = color;
      ctx.fillRect(1, 0, 1, 1);
      ctx.fillRect(0, 1, 3, 3);
      ctx.fillRect(1, 4, 1, 3); // legs together
    }),
  );

  // ---- cars (facing right / left) ----
  const carDraw = (color: string, left: boolean) =>
    tile(12, 6, (ctx) => {
      ctx.fillStyle = color;
      ctx.fillRect(0, 2, 12, 3);
      ctx.fillRect(2, 0, 8, 3);
      ctx.fillStyle = p.carWindow;
      ctx.fillRect(left ? 3 : 5, 1, 4, 2);
      ctx.fillStyle = '#000000';
      ctx.fillRect(2, 5, 2, 1);
      ctx.fillRect(8, 5, 2, 1);
      ctx.fillStyle = p.headlight;
      ctx.fillRect(left ? 0 : 11, 2, 1, 1);
      ctx.fillStyle = p.taillight;
      ctx.fillRect(left ? 11 : 0, 2, 1, 1);
    });
  const car = p.car.map((c) => carDraw(c, false));
  const carLeft = p.car.map((c) => carDraw(c, true));

  const beacon = tile(3, 3, (ctx) => {
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(1, 0, 1, 3);
    ctx.fillRect(0, 1, 3, 1);
  });

  return {
    wallSlice,
    stoppedSlice,
    scaffoldSlice,
    base,
    roof,
    windowLit,
    windowDark,
    windowGlass,
    windowShutter,
    glow,
    road,
    sidewalk,
    ground,
    streetlight,
    person,
    personAlt,
    car,
    carLeft,
    beacon,
    destroy() {
      for (const t of all) t.destroy(true);
    },
  };
}
