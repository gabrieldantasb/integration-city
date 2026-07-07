import { Container, Sprite } from 'pixi.js';
import { seededRandom } from './palette';
import type { RowGeometry } from './layout';
import { ROAD_H, SIDEWALK_H } from './layout';
import type { TextureSet } from './textures';

interface Walker {
  sprite: Sprite;
  speed: number;
  dir: 1 | -1;
  variant: number;
  row: RowGeometry;
  phase: number;
}

interface Car {
  sprite: Sprite;
  speed: number;
  dir: 1 | -1;
  variant: number;
  row: RowGeometry;
}

/**
 * Ambient life: pixel pedestrians on sidewalks, cars on roads. Sprites are
 * parented into per-row containers so painter's order stays correct
 * (a car on the front street drives in front of back-row towers).
 */
export class AmbientLayer {
  private walkers: Walker[] = [];
  private cars: Car[] = [];

  constructor(private textures: TextureSet) {}

  clear() {
    for (const w of this.walkers) w.sprite.destroy();
    for (const c of this.cars) c.sprite.destroy();
    this.walkers = [];
    this.cars = [];
  }

  populate(
    rows: Array<{ geometry: RowGeometry; container: Container }>,
    activityLevel: number,
    seed: number,
  ) {
    this.clear();
    const rnd = seededRandom(seed);

    for (const { geometry: row, container } of rows) {
      const width = row.maxX - row.minX;
      const walkerCount = Math.min(14, Math.max(2, Math.round((width / 130) * (0.5 + activityLevel))));
      const carCount = Math.min(8, Math.max(1, Math.round((width / 260) * (0.5 + activityLevel))));

      for (let i = 0; i < walkerCount; i++) {
        const dir = (rnd() < 0.5 ? 1 : -1) as 1 | -1;
        const variant = Math.floor(rnd() * this.textures.person.length);
        const sprite = new Sprite(this.textures.person[variant]);
        sprite.position.set(
          row.minX + rnd() * width,
          row.baseline + SIDEWALK_H - 7, // feet on the sidewalk
        );
        container.addChild(sprite);
        this.walkers.push({
          sprite,
          speed: 0.12 + rnd() * 0.15,
          dir,
          variant,
          row,
          phase: rnd() * 1000,
        });
      }

      for (let i = 0; i < carCount; i++) {
        const dir = (rnd() < 0.5 ? 1 : -1) as 1 | -1;
        const variant = Math.floor(rnd() * this.textures.car.length);
        const sprite = new Sprite(dir === 1 ? this.textures.car[variant] : this.textures.carLeft[variant]);
        // Two lanes: rightbound in the lower lane, leftbound upper
        const laneY = row.baseline + SIDEWALK_H + (dir === 1 ? ROAD_H - 7 : 2);
        sprite.position.set(row.minX + rnd() * width, laneY);
        container.addChild(sprite);
        this.cars.push({ sprite, speed: 0.8 + rnd() * 0.9, dir, variant, row });
      }
    }
  }

  setTextures(textures: TextureSet) {
    this.textures = textures;
    for (const w of this.walkers) w.sprite.texture = textures.person[w.variant]!;
    for (const c of this.cars) c.sprite.texture = (c.dir === 1 ? textures.car : textures.carLeft)[c.variant]!;
  }

  update(dt: number, elapsed: number) {
    for (const w of this.walkers) {
      w.sprite.x += w.speed * w.dir * dt;
      // Two-frame walk cycle
      const frame = Math.floor((elapsed + w.phase) / 240) % 2;
      w.sprite.texture = (frame === 0 ? this.textures.person : this.textures.personAlt)[w.variant]!;
      if (w.sprite.x > w.row.maxX) w.sprite.x = w.row.minX;
      if (w.sprite.x < w.row.minX) w.sprite.x = w.row.maxX;
    }
    for (const c of this.cars) {
      c.sprite.x += c.speed * c.dir * dt;
      if (c.sprite.x > c.row.maxX + 20) c.sprite.x = c.row.minX - 20;
      if (c.sprite.x < c.row.minX - 20) c.sprite.x = c.row.maxX + 20;
    }
  }
}
