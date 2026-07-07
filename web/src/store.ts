import { create } from 'zustand';
import type { ThemeMode } from './city/palette';

export type ThemeSetting = ThemeMode | 'auto';

const THEME_KEY = 'integration-city-theme';

function initialThemeSetting(): ThemeSetting {
  const stored = localStorage.getItem(THEME_KEY);
  if (stored === 'day' || stored === 'night' || stored === 'auto') return stored;
  // First load: respect the OS preference
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'night' : 'day';
}

export function resolveTheme(setting: ThemeSetting, now = new Date()): ThemeMode {
  if (setting !== 'auto') return setting;
  const hour = now.getHours();
  return hour >= 6 && hour < 18 ? 'day' : 'night';
}

interface UIState {
  themeSetting: ThemeSetting;
  setThemeSetting: (t: ThemeSetting) => void;
  envId: string | null;
  setEnv: (id: string | null) => void;
  selectedAppId: string | null;
  select: (id: string | null) => void;
}

export const useUIStore = create<UIState>((set) => ({
  themeSetting: initialThemeSetting(),
  setThemeSetting: (t) => {
    localStorage.setItem(THEME_KEY, t);
    set({ themeSetting: t });
  },
  envId: null,
  setEnv: (id) => set({ envId: id, selectedAppId: null }),
  selectedAppId: null,
  select: (id) => set({ selectedAppId: id }),
}));
