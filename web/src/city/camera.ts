import type { Container } from 'pixi.js';

/**
 * Click-drag pan with momentum + wheel zoom-to-cursor for a Pixi container.
 * Zoom snaps rendering stays crisp because all textures are nearest-neighbor.
 */
const MAX_FLING = 24;

export class Camera {
  scale = 2;
  minScale = 0.6;
  maxScale = 6;

  private bounds: { minX: number; maxX: number; minY: number; maxY: number } | null = null;
  private vx = 0;
  private vy = 0;
  private dragging = false;
  private lastX = 0;
  private lastY = 0;
  private lastMoveTime = 0;
  private totalDragDistance = 0;

  constructor(
    private world: Container,
    private viewport: { width: number; height: number },
  ) {}

  resize(width: number, height: number) {
    this.viewport = { width, height };
  }

  /** World-space box the camera is not allowed to lose sight of. */
  setBounds(bounds: { minX: number; maxX: number; minY: number; maxY: number }) {
    this.bounds = bounds;
  }

  /**
   * Keep at least part of the city on screen: clamp the world position so
   * the city's screen-space box always overlaps the viewport.
   */
  private clampToBounds() {
    if (!this.bounds) return;
    const margin = 120;
    const s = this.scale;
    const pos = this.world.position;

    const minPosX = margin - this.bounds.maxX * s; // city's right edge >= margin
    const maxPosX = this.viewport.width - margin - this.bounds.minX * s;
    if (pos.x < minPosX) (pos.x = minPosX), (this.vx = 0);
    if (pos.x > maxPosX) (pos.x = maxPosX), (this.vx = 0);

    const minPosY = margin - this.bounds.maxY * s;
    const maxPosY = this.viewport.height - margin - this.bounds.minY * s;
    if (pos.y < minPosY) (pos.y = minPosY), (this.vy = 0);
    if (pos.y > maxPosY) (pos.y = maxPosY), (this.vy = 0);
  }

  /** Visible world-space rectangle (for the minimap). */
  worldView(): { x: number; y: number; w: number; h: number } {
    return {
      x: -this.world.position.x / this.scale,
      y: -this.world.position.y / this.scale,
      w: this.viewport.width / this.scale,
      h: this.viewport.height / this.scale,
    };
  }

  /** Center the camera on a world-space point. */
  centerOn(wx: number, wy: number) {
    this.world.scale.set(this.scale);
    this.world.position.set(
      this.viewport.width / 2 - wx * this.scale,
      this.viewport.height / 2 - wy * this.scale,
    );
    this.vx = 0;
    this.vy = 0;
  }

  pointerDown(x: number, y: number) {
    this.dragging = true;
    this.lastX = x;
    this.lastY = y;
    this.lastMoveTime = performance.now();
    this.totalDragDistance = 0;
    this.vx = 0;
    this.vy = 0;
  }

  pointerMove(x: number, y: number) {
    if (!this.dragging) return;
    const dx = x - this.lastX;
    const dy = y - this.lastY;
    this.world.position.x += dx;
    this.world.position.y += dy;
    this.totalDragDistance += Math.abs(dx) + Math.abs(dy);

    const now = performance.now();
    const dt = Math.max(1, now - this.lastMoveTime);
    // Exponential smoothing of velocity for a natural release feel,
    // capped so synthetic/fast drags can't fling the city off screen
    this.vx = Math.max(-MAX_FLING, Math.min(MAX_FLING, 0.8 * (dx / dt) * 16 + 0.2 * this.vx));
    this.vy = Math.max(-MAX_FLING, Math.min(MAX_FLING, 0.8 * (dy / dt) * 16 + 0.2 * this.vy));
    this.lastMoveTime = now;
    this.lastX = x;
    this.lastY = y;
    this.clampToBounds();
  }

  /** @returns true when the gesture was a drag (suppress click-through) */
  pointerUp(): boolean {
    this.dragging = false;
    // Stale velocity (finger held still before release) should not fling
    if (performance.now() - this.lastMoveTime > 80) {
      this.vx = 0;
      this.vy = 0;
    }
    return this.totalDragDistance > 6;
  }

  wheel(deltaY: number, cursorX: number, cursorY: number) {
    const factor = Math.exp(-deltaY * 0.0012);
    const next = Math.min(this.maxScale, Math.max(this.minScale, this.scale * factor));
    if (next === this.scale) return;
    // Keep the world point under the cursor fixed while scaling
    const worldX = (cursorX - this.world.position.x) / this.scale;
    const worldY = (cursorY - this.world.position.y) / this.scale;
    this.scale = next;
    this.world.scale.set(next);
    this.world.position.set(cursorX - worldX * next, cursorY - worldY * next);
    this.clampToBounds();
  }

  /** Per-frame: apply momentum decay. dt in frames (Pixi ticker deltaTime). */
  update(dt: number) {
    if (this.dragging) return;
    if (Math.abs(this.vx) < 0.02 && Math.abs(this.vy) < 0.02) return;
    this.world.position.x += this.vx * dt;
    this.world.position.y += this.vy * dt;
    const decay = Math.pow(0.92, dt);
    this.vx *= decay;
    this.vy *= decay;
    this.clampToBounds();
  }
}
