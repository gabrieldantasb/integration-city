import { Application, Container, TilingSprite } from 'pixi.js';
import type { App } from '@integration-city/shared';
import { Building } from './Building';
import { Camera } from './camera';
import { AmbientLayer } from './ambient';
import { computeLayout, ROAD_H, SIDEWALK_H, type CityLayout, type RowGeometry } from './layout';
import { buildTextures, type TextureSet } from './textures';
import { hashString, palette, type ThemeMode } from './palette';

export interface CityRendererOptions {
  onSelectBuilding?: (appId: string | null) => void;
}

/**
 * Owns the Pixi application. The world is a stack of street-row containers
 * drawn back-to-front — each row holds its ground strip, its buildings, and
 * its ambient sprites, so a front street renders in front of back-row
 * towers. React drives this via setApps/setTheme; it never fetches data.
 */
export class CityRenderer {
  private app: Application | null = null;
  private world = new Container();
  private rowContainers: Container[] = [];
  private groundGroups: Container[] = [];
  private groundPlane: TilingSprite | null = null;
  private ambient!: AmbientLayer;
  private camera!: Camera;
  private textures!: TextureSet;
  private mode: ThemeMode = 'night';
  private buildings = new Map<string, Building>();
  private layout: CityLayout | null = null;
  private envId: string | null = null;
  private elapsed = 0;
  private destroyed = false;
  private pendingApps: App[] | null = null;
  private pendingEnvId: string | null = null;

  constructor(private options: CityRendererOptions = {}) {}

  async init(canvasHost: HTMLElement, mode: ThemeMode) {
    this.mode = mode;
    const app = new Application();
    await app.init({
      resizeTo: canvasHost,
      backgroundAlpha: 0, // sky comes from themed CSS behind the canvas
      antialias: false,
      roundPixels: true,
    });
    if (this.destroyed) {
      // React strict-mode double-mount: init resolved after destroy
      app.destroy(true);
      return;
    }
    this.app = app;
    canvasHost.appendChild(app.canvas);

    this.textures = buildTextures(palette(this.mode), this.mode);
    this.ambient = new AmbientLayer(this.textures);
    app.stage.addChild(this.world);

    this.camera = new Camera(this.world, { width: app.screen.width, height: app.screen.height });

    // Pointer handling on the stage: drag = pan, tap on a building = select
    app.stage.eventMode = 'static';
    app.stage.hitArea = app.screen;
    let dragWasPan = false;
    app.stage.on('pointerdown', (e) => {
      this.camera.pointerDown(e.global.x, e.global.y);
    });
    app.stage.on('pointermove', (e) => {
      this.camera.pointerMove(e.global.x, e.global.y);
    });
    const endDrag = () => {
      dragWasPan = this.camera.pointerUp();
    };
    app.stage.on('pointerup', endDrag);
    app.stage.on('pointerupoutside', endDrag);
    app.stage.on('pointertap', (e) => {
      if (dragWasPan) return;
      const target = e.target;
      if (target instanceof Building) {
        this.options.onSelectBuilding?.(target.appId);
      } else {
        this.options.onSelectBuilding?.(null);
      }
    });
    app.canvas.addEventListener('wheel', this.onWheel, { passive: false });

    app.renderer.on('resize', (w: number, h: number) => this.camera.resize(w, h));

    app.ticker.add((ticker) => {
      this.elapsed += ticker.deltaMS;
      this.camera.update(ticker.deltaTime);
      for (const b of this.buildings.values()) b.update(this.elapsed);
      this.ambient.update(ticker.deltaTime, this.elapsed);
    });

    if (this.pendingApps && this.pendingEnvId) {
      this.setApps(this.pendingEnvId, this.pendingApps);
      this.pendingApps = null;
      this.pendingEnvId = null;
    }
  }

  private onWheel = (e: WheelEvent) => {
    e.preventDefault();
    if (!this.app) return;
    const rect = this.app.canvas.getBoundingClientRect();
    this.camera.wheel(e.deltaY, e.clientX - rect.left, e.clientY - rect.top);
  };

  /** Replace or update the rendered city. Diffs by app id. */
  setApps(envId: string, apps: App[]) {
    if (!this.app) {
      // init() still awaiting — buffer the latest data
      this.pendingEnvId = envId;
      this.pendingApps = apps;
      return;
    }
    const envChanged = envId !== this.envId;
    const layout = computeLayout(envId, apps);
    const layoutChanged =
      envChanged ||
      this.layout === null ||
      layout.lots.length !== this.layout.lots.length ||
      layout.lots.some((lot, i) => {
        const prev = this.layout!.lots[i];
        return (
          lot.appId !== prev?.appId || lot.floors !== prev?.floors || lot.width !== prev?.width
        );
      });

    this.envId = envId;
    this.layout = layout;
    const appById = new Map(apps.map((a) => [a.id, a]));

    if (layoutChanged) {
      this.rebuildCity(layout, appById, apps, envId);
      this.camera.setBounds(layout.bounds);
      if (envChanged) {
        const cx = (layout.bounds.minX + layout.bounds.maxX) / 2;
        const cy = (layout.bounds.minY * 0.35 + layout.bounds.maxY) / 2;
        this.camera.centerOn(cx, cy);
      }
    } else {
      for (const [id, building] of this.buildings) {
        const data = appById.get(id);
        if (data) building.applyStatus(data);
      }
    }
  }

  private rebuildCity(layout: CityLayout, appById: Map<string, App>, apps: App[], envId: string) {
    this.ambient.clear();
    this.world.removeChildren();
    for (const b of this.buildings.values()) b.destroy({ children: true });
    this.buildings.clear();
    this.rowContainers = [];
    this.groundGroups = [];

    // One ground plane under the whole city so rows don't float in the sky
    const first = layout.rows[0];
    this.groundPlane = null;
    if (first) {
      const minX = Math.min(...layout.rows.map((r) => r.minX));
      const maxX = Math.max(...layout.rows.map((r) => r.maxX));
      const top = first.baseline - 40;
      const bottom = layout.bounds.maxY + 40;
      this.groundPlane = new TilingSprite({
        texture: this.textures.ground,
        width: maxX - minX,
        height: bottom - top,
      });
      this.groundPlane.position.set(minX, top);
      this.world.addChild(this.groundPlane);
    }

    const ambientRows: Array<{ geometry: RowGeometry; container: Container }> = [];

    for (const row of layout.rows) {
      const rowContainer = new Container();
      this.world.addChild(rowContainer);
      this.rowContainers.push(rowContainer);

      const groundGroup = new Container();
      rowContainer.addChild(groundGroup);
      this.groundGroups.push(groundGroup);
      this.buildGroundStrip(groundGroup, row);

      for (const lot of layout.lots) {
        if (lot.row !== row.index) continue;
        const data = appById.get(lot.appId);
        if (!data) continue;
        const building = new Building(lot, data, this.textures, this.mode);
        this.buildings.set(lot.appId, building);
        rowContainer.addChild(building);
      }

      // Ambient sprites go on top within the row (sidewalk/road are the
      // row's front edge, so people/cars pass in front of building bases)
      const ambientContainer = new Container();
      rowContainer.addChild(ambientContainer);
      ambientRows.push({ geometry: row, container: ambientContainer });
    }

    const running = apps.filter((a) => a.status === 'running').length;
    this.ambient.populate(ambientRows, apps.length ? running / apps.length : 0.3, hashString(envId));
  }

  private buildGroundStrip(into: Container, row: RowGeometry) {
    const rowContainer = into;
    const width = row.maxX - row.minX;

    const ground = new TilingSprite({ texture: this.textures.ground, width, height: 40 });
    ground.position.set(row.minX, row.baseline - 14);
    rowContainer.addChild(ground);

    const sidewalk = new TilingSprite({ texture: this.textures.sidewalk, width, height: SIDEWALK_H });
    sidewalk.position.set(row.minX, row.baseline);
    rowContainer.addChild(sidewalk);

    const road = new TilingSprite({ texture: this.textures.road, width, height: ROAD_H });
    road.position.set(row.minX, row.baseline + SIDEWALK_H);
    rowContainer.addChild(road);

    // Streetlights every ~90px along the sidewalk
    for (let x = row.minX + 30; x < row.maxX - 10; x += 90) {
      const light = new TilingSprite({ texture: this.textures.streetlight, width: 3, height: 18 });
      light.position.set(x, row.baseline - 12);
      rowContainer.addChild(light);
    }
  }

  setTheme(mode: ThemeMode) {
    if (mode === this.mode || !this.app) {
      this.mode = mode;
      return;
    }
    this.mode = mode;
    const old = this.textures;
    this.textures = buildTextures(palette(mode), mode);
    for (const b of this.buildings.values()) b.setTheme(mode, this.textures);
    this.ambient.setTextures(this.textures);
    // Re-skin ground with the new palette (buildings/ambient keep their
    // instances, so camera position and animations are undisturbed)
    if (this.groundPlane) this.groundPlane.texture = this.textures.ground;
    if (this.layout) {
      for (let i = 0; i < this.layout.rows.length; i++) {
        const group = this.groundGroups[i];
        const row = this.layout.rows[i];
        if (!group || !row) continue;
        for (const child of group.removeChildren()) child.destroy();
        this.buildGroundStrip(group, row);
      }
    }
    old.destroy();
  }

  /** Snapshot for the minimap overlay: city bounds, buildings, camera view. */
  minimapData(): {
    bounds: CityLayout['bounds'];
    buildings: Array<{ x: number; y: number; w: number; h: number; status: string }>;
    view: { x: number; y: number; w: number; h: number };
  } | null {
    if (!this.app || !this.layout) return null;
    return {
      bounds: this.layout.bounds,
      buildings: [...this.buildings.values()].map((b) => ({
        x: b.lot.x,
        y: b.lot.baseline,
        w: b.lot.width,
        h: b.lot.floors * 10 + 18,
        status: b.currentStatus,
      })),
      view: this.camera.worldView(),
    };
  }

  /** Center the camera on a world point (minimap click navigation). */
  centerOn(wx: number, wy: number) {
    if (this.app) this.camera.centerOn(wx, wy);
  }

  destroy() {
    this.destroyed = true;
    if (this.app) {
      this.app.canvas.removeEventListener('wheel', this.onWheel);
      this.app.destroy(true, { children: true });
      this.app = null;
    }
  }
}
