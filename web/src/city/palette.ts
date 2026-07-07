/**
 * Palette system: every color the city uses, in a day and a night variant.
 * Textures are generated per-theme from these values, so a theme switch is
 * a palette swap, not a second asset set.
 */

export type ThemeMode = 'day' | 'night';

export interface CityPalette {
  /** Building wall color schemes — one per variant, picked by app-name hash */
  walls: string[];
  wallShade: string[];
  /** Neon trim colors (roof edges, signs) — picked by app-name hash */
  neon: string[];
  windowLit: string;
  windowLitCore: string;
  windowDark: string;
  windowGlass: string;
  windowShutter: string;
  roof: string;
  roofEdge: string;
  base: string;
  door: string;
  road: string;
  roadLine: string;
  sidewalk: string;
  sidewalkEdge: string;
  ground: string;
  scaffold: string;
  scaffoldBeam: string;
  failGlow: string;
  stoppedWall: string;
  stoppedShade: string;
  streetlight: string;
  person: string[];
  car: string[];
  carWindow: string;
  headlight: string;
  taillight: string;
}

export const NIGHT: CityPalette = {
  walls: ['#2b3052', '#33294e', '#243b4d', '#3a2f45', '#28414a', '#372c3f'],
  wallShade: ['#1d2138', '#231c36', '#182934', '#292032', '#1b2d33', '#261e2c'],
  neon: ['#37f3ff', '#ff4fd8', '#ffd94f', '#7dff6a', '#ff8a3d', '#b26bff'],
  windowLit: '#ffd97a',
  windowLitCore: '#fff3c4',
  windowDark: '#181c30',
  windowGlass: '#1e2742',
  windowShutter: '#242848',
  roof: '#1a1e36',
  roofEdge: '#454c78',
  base: '#171a2e',
  door: '#0f1222',
  road: '#101322',
  roadLine: '#2f3a68',
  sidewalk: '#20264a',
  sidewalkEdge: '#333c6e',
  ground: '#141830',
  scaffold: '#2c3050',
  scaffoldBeam: '#4a507e',
  failGlow: '#ff3355',
  stoppedWall: '#23263c',
  stoppedShade: '#1a1c2e',
  streetlight: '#8fe8ff',
  person: ['#7de8ff', '#ff9de0', '#ffe08a', '#a5ff9e', '#c9a6ff', '#ffb37d'],
  car: ['#3ec6e0', '#e04f9e', '#d8b23e', '#7bd457', '#e0703e', '#8f5ce0'],
  carWindow: '#101528',
  headlight: '#fff6c9',
  taillight: '#ff5566',
};

export const DAY: CityPalette = {
  walls: ['#aeb6e8', '#c3aee0', '#9fc4d8', '#d0b4c8', '#a3cfd2', '#c9b3bd'],
  wallShade: ['#8f97cc', '#a690c6', '#82a9bf', '#b697ad', '#86b4b8', '#ad96a2'],
  neon: ['#0899b8', '#c22a97', '#b8930a', '#3aa023', '#c2601d', '#7a3ac2'],
  windowLit: '#ffe9a8',
  windowLitCore: '#fff8dd',
  windowDark: '#3d4568',
  windowGlass: '#cfe6f5',
  windowShutter: '#8d93b5',
  roof: '#767ea8',
  roofEdge: '#5b628c',
  base: '#8189b4',
  door: '#4a5178',
  road: '#6b7290',
  roadLine: '#e8ecff',
  sidewalk: '#a8aec8',
  sidewalkEdge: '#8d93b0',
  ground: '#9fb4a0',
  scaffold: '#b0a488',
  scaffoldBeam: '#8a7f66',
  failGlow: '#e0304f',
  stoppedWall: '#9c9fae',
  stoppedShade: '#84879a',
  streetlight: '#6b7290',
  person: ['#2a7a96', '#b04585', '#96780a', '#3f8a2e', '#7a4ab0', '#b0662a'],
  car: ['#2aa4c4', '#c43a88', '#c49a2a', '#5cb43e', '#c46a2a', '#7a44c4'],
  carWindow: '#dceefc',
  headlight: '#fff6c9',
  taillight: '#e04055',
};

export function palette(mode: ThemeMode): CityPalette {
  return mode === 'day' ? DAY : NIGHT;
}

/** Stable non-crypto hash for deterministic variant/lot assignment. */
export function hashString(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/** Seeded PRNG (mulberry32) for deterministic layout jitter. */
export function seededRandom(seed: number): () => number {
  let a = seed;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
