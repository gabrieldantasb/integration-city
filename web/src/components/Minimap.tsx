import { useEffect, useRef } from 'react';
import type { CityRenderer } from '../city/CityRenderer';

const STATUS_COLORS: Record<string, string> = {
  running: '#ffd97a',
  partial: '#ffd97a',
  starting: '#ffb347',
  failed: '#ff3355',
  stopped: '#3a4066',
  undeployed: '#2c3050',
  unknown: '#3a4066',
};

const W = 200;
const H = 130;
const PAD = 10;

/**
 * Minimap overlay: building footprints colored by status + the current
 * camera viewport. Click to jump the camera to that spot.
 */
export default function Minimap({ renderer }: { renderer: CityRenderer | null }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const transformRef = useRef<{ scale: number; ox: number; oy: number } | null>(null);

  useEffect(() => {
    if (!renderer) return;
    let raf = 0;
    const draw = () => {
      raf = requestAnimationFrame(draw);
      const canvas = canvasRef.current;
      const data = renderer.minimapData();
      if (!canvas || !data) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      const { bounds, buildings, view } = data;
      const worldW = bounds.maxX - bounds.minX;
      const worldH = bounds.maxY - bounds.minY;
      const scale = Math.min((W - PAD * 2) / worldW, (H - PAD * 2) / worldH);
      const ox = PAD + ((W - PAD * 2) - worldW * scale) / 2 - bounds.minX * scale;
      const oy = PAD + ((H - PAD * 2) - worldH * scale) / 2 - bounds.minY * scale;
      transformRef.current = { scale, ox, oy };

      ctx.clearRect(0, 0, W, H);
      for (const b of buildings) {
        ctx.fillStyle = STATUS_COLORS[b.status] ?? STATUS_COLORS.unknown!;
        ctx.fillRect(
          ox + b.x * scale,
          oy + (b.y - b.h) * scale,
          Math.max(2, b.w * scale),
          Math.max(2, b.h * scale),
        );
      }
      // Camera viewport
      ctx.strokeStyle = 'rgba(55, 243, 255, 0.9)';
      ctx.lineWidth = 1;
      ctx.strokeRect(ox + view.x * scale, oy + view.y * scale, view.w * scale, view.h * scale);
    };
    draw();
    return () => cancelAnimationFrame(raf);
  }, [renderer]);

  return (
    <canvas
      ref={canvasRef}
      className="minimap"
      width={W}
      height={H}
      onClick={(e) => {
        const t = transformRef.current;
        if (!t || !renderer) return;
        const rect = e.currentTarget.getBoundingClientRect();
        const wx = (e.clientX - rect.left - t.ox) / t.scale;
        const wy = (e.clientY - rect.top - t.oy) / t.scale;
        renderer.centerOn(wx, wy);
      }}
    />
  );
}
