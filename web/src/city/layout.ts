import type { App } from '@integration-city/shared';
import { hashString, seededRandom } from './palette';
import { TIERS, tierFor, floorsFor, type TierName } from './textures';

/**
 * Deterministic city layout: buildings sit on horizontal street rows,
 * drawn back-to-front. Seeded by env id + app names so buildings never
 * jump between refreshes; new apps fill the next lot, removed apps free it.
 */

export const ROW_HEIGHT = 120;
export const SIDEWALK_H = 6;
export const ROAD_H = 14;
export const LOT_GAP_MIN = 8;
export const LOT_GAP_VAR = 14;

export interface Lot {
  appId: string;
  appName: string;
  tier: TierName;
  floors: number;
  /** Left edge of the building in world units */
  x: number;
  /** Baseline (street level) y in world units */
  baseline: number;
  row: number;
  width: number;
  /** Deterministic per-app style rolls */
  variant: number;
  neonIdx: number;
}

export interface CityLayout {
  lots: Lot[];
  rows: RowGeometry[];
  /** Bounding box of the whole city in world units */
  bounds: { minX: number; maxX: number; minY: number; maxY: number };
}

export interface RowGeometry {
  index: number;
  baseline: number;
  minX: number;
  maxX: number;
}

interface Placed {
  app: App;
  tier: TierName;
  floors: number;
  width: number;
  hash: number;
}

export function computeLayout(envId: string, apps: App[]): CityLayout {
  const placed: Placed[] = apps
    .map((app) => {
      const tier = tierFor(app.totalVCores);
      return {
        app,
        tier,
        floors: floorsFor(app.totalVCores),
        width: TIERS[tier].width,
        hash: hashString(`${envId}:${app.name}`),
      };
    })
    // Stable order by name hash → lot assignment survives list reordering
    .sort((a, b) => a.hash - b.hash || a.app.name.localeCompare(b.app.name));

  // Aim for wide-ish rows: ~sqrt layout with a horizontal bias
  const rowCount = Math.max(1, Math.round(Math.sqrt(placed.length / 2.4)));
  const perRow = Math.ceil(placed.length / rowCount);

  const lots: Lot[] = [];
  const rows: RowGeometry[] = [];
  const rnd = seededRandom(hashString(envId));

  let globalMinX = Infinity;
  let globalMaxX = -Infinity;

  for (let r = 0; r < rowCount; r++) {
    const rowApps = placed.slice(r * perRow, (r + 1) * perRow);
    if (rowApps.length === 0) break;
    const baseline = r * ROW_HEIGHT;

    // Center each row around x=0 for a roughly symmetric skyline
    const totalWidth = rowApps.reduce(
      (acc, b) => acc + b.width + LOT_GAP_MIN + Math.floor(rnd() * LOT_GAP_VAR),
      0,
    );
    let x = -totalWidth / 2;
    const rowMinX = x;

    for (const b of rowApps) {
      lots.push({
        appId: b.app.id,
        appName: b.app.name,
        tier: b.tier,
        floors: b.floors,
        x,
        baseline,
        row: r,
        width: b.width,
        variant: b.hash % 6,
        neonIdx: (b.hash >>> 3) % 6,
      });
      x += b.width + LOT_GAP_MIN + Math.floor(rnd() * LOT_GAP_VAR);
    }

    rows.push({ index: r, baseline, minX: rowMinX - 60, maxX: x + 60 });
    globalMinX = Math.min(globalMinX, rowMinX - 60);
    globalMaxX = Math.max(globalMaxX, x + 60);
  }

  const maxBuildingH = 24 * 10 + 12 + 6; // tallest possible building
  return {
    lots,
    rows,
    bounds: {
      minX: globalMinX,
      maxX: globalMaxX,
      minY: -maxBuildingH,
      maxY: (rows.length - 1) * ROW_HEIGHT + ROAD_H + SIDEWALK_H + 20,
    },
  };
}
