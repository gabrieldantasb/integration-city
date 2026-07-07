import { useEffect, useRef } from 'react';
import type { App } from '@integration-city/shared';
import { CityRenderer } from '../city/CityRenderer';
import type { ThemeMode } from '../city/palette';

interface Props {
  envId: string;
  apps: App[];
  mode: ThemeMode;
  onSelect: (appId: string | null) => void;
  onReady?: (renderer: CityRenderer | null) => void;
}

export default function CityCanvas({ envId, apps, mode, onSelect, onReady }: Props) {
  const hostRef = useRef<HTMLDivElement>(null);
  const rendererRef = useRef<CityRenderer | null>(null);
  const onSelectRef = useRef(onSelect);
  onSelectRef.current = onSelect;
  const onReadyRef = useRef(onReady);
  onReadyRef.current = onReady;

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    const renderer = new CityRenderer({
      onSelectBuilding: (id) => onSelectRef.current(id),
    });
    rendererRef.current = renderer;
    void renderer.init(host, mode).then(() => {
      // Guard against StrictMode double-mount: only surface the renderer
      // that is still current (a destroyed one may resolve init later)
      if (rendererRef.current === renderer) onReadyRef.current?.(renderer);
    });
    return () => {
      onReadyRef.current?.(null);
      renderer.destroy();
      rendererRef.current = null;
    };
    // mode changes are handled via setTheme below, not re-init
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    rendererRef.current?.setApps(envId, apps);
  }, [envId, apps]);

  useEffect(() => {
    rendererRef.current?.setTheme(mode);
  }, [mode]);

  return <div ref={hostRef} className="city-canvas" />;
}
