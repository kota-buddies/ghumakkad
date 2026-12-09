import type { MapColorKey } from '../types/map';

export const MAP_COLORS = {
  unvisitedFill: '#E5E8E3',
  unvisitedHover: '#D6DDD4',
  strokeLight: '#FFFFFF',
  strokeSelected: '#111915',
  labelDark: '#1C2620',
  labelLight: '#FFFFFF',
} as const;

export interface ChoroplethStop {
  minRatio: number;
  fill: string;
  isDark: boolean;
  label: string;
}

export interface MapColorTheme {
  key: MapColorKey;
  label: string;
  primary: string;
  primaryHover: string;
  selectedBorder: string;
  softBg: string;
  softBorder: string;
  /** 6-stop sequential intensity scale for By district mode (0%, 1-24%, 25-49%, 50-74%, 75-99%, 100%) */
  choropleth: ChoroplethStop[];
  /** Share Card fills tuned against the deep plum-to-terracotta sunset canvas */
  shareVisited: string;
  shareChoropleth: Array<{ minRatio: number; fill: string; isDark: boolean }>;
}

export const MAP_COLOR_THEMES: Record<MapColorKey, MapColorTheme> = {
  saffron: {
    key: 'saffron',
    label: 'Sunset Saffron',
    primary: '#EC6C1E',
    primaryHover: '#D45B12',
    selectedBorder: '#7A2E07',
    softBg: '#FFF4EC',
    softBorder: '#F7CEB0',
    choropleth: [
      { minRatio: 0, fill: '#E5E8E3', isDark: false, label: '0%' },
      { minRatio: 0.0001, fill: '#FDE0C7', isDark: false, label: '1–24%' },
      { minRatio: 0.25, fill: '#F9B47E', isDark: false, label: '25–49%' },
      { minRatio: 0.5, fill: '#F08234', isDark: true, label: '50–74%' },
      { minRatio: 0.75, fill: '#D95D14', isDark: true, label: '75–99%' },
      { minRatio: 1, fill: '#A8410B', isDark: true, label: '100%' },
    ],
    shareVisited: '#EC6C1E',
    shareChoropleth: [
      { minRatio: 0, fill: '#423B52', isDark: true },
      { minRatio: 0.0001, fill: '#8E3E3B', isDark: true },
      { minRatio: 0.25, fill: '#C45328', isDark: true },
      { minRatio: 0.5, fill: '#EC6C1E', isDark: true },
      { minRatio: 0.75, fill: '#F78428', isDark: true },
      { minRatio: 1, fill: '#FFB24A', isDark: false },
    ],
  },
  emerald: {
    key: 'emerald',
    label: 'Forest Emerald',
    primary: '#16804D',
    primaryHover: '#11683E',
    selectedBorder: '#0B3D24',
    softBg: '#EEF8F2',
    softBorder: '#B7DFC7',
    choropleth: [
      { minRatio: 0, fill: '#E5E8E3', isDark: false, label: '0%' },
      { minRatio: 0.0001, fill: '#C9EAD5', isDark: false, label: '1–24%' },
      { minRatio: 0.25, fill: '#86CEA2', isDark: false, label: '25–49%' },
      { minRatio: 0.5, fill: '#339D66', isDark: true, label: '50–74%' },
      { minRatio: 0.75, fill: '#177E4B', isDark: true, label: '75–99%' },
      { minRatio: 1, fill: '#0E5A35', isDark: true, label: '100%' },
    ],
    shareVisited: '#22B56B',
    shareChoropleth: [
      { minRatio: 0, fill: '#423B52', isDark: true },
      { minRatio: 0.0001, fill: '#2B5E54', isDark: true },
      { minRatio: 0.25, fill: '#228761', isDark: true },
      { minRatio: 0.5, fill: '#22B56B', isDark: true },
      { minRatio: 0.75, fill: '#57D18F', isDark: false },
      { minRatio: 1, fill: '#A2ECC2', isDark: false },
    ],
  },
  cobalt: {
    key: 'cobalt',
    label: 'Royal Cobalt',
    primary: '#2563EB',
    primaryHover: '#1D4ED8',
    selectedBorder: '#172554',
    softBg: '#EFF6FF',
    softBorder: '#BFDBFE',
    choropleth: [
      { minRatio: 0, fill: '#E5E8E3', isDark: false, label: '0%' },
      { minRatio: 0.0001, fill: '#DBEAFE', isDark: false, label: '1–24%' },
      { minRatio: 0.25, fill: '#93C5FD', isDark: false, label: '25–49%' },
      { minRatio: 0.5, fill: '#3B82F6', isDark: true, label: '50–74%' },
      { minRatio: 0.75, fill: '#1D4ED8', isDark: true, label: '75–99%' },
      { minRatio: 1, fill: '#1E3A8A', isDark: true, label: '100%' },
    ],
    shareVisited: '#4B8BFF',
    shareChoropleth: [
      { minRatio: 0, fill: '#423B52', isDark: true },
      { minRatio: 0.0001, fill: '#3E4C80', isDark: true },
      { minRatio: 0.25, fill: '#3865B8', isDark: true },
      { minRatio: 0.5, fill: '#4B8BFF', isDark: true },
      { minRatio: 0.75, fill: '#7EB0FF', isDark: false },
      { minRatio: 1, fill: '#BAD6FF', isDark: false },
    ],
  },
  crimson: {
    key: 'crimson',
    label: 'Jaipur Rose',
    primary: '#C8374B',
    primaryHover: '#A82A3B',
    selectedBorder: '#691522',
    softBg: '#FFF1F3',
    softBorder: '#FAC4CC',
    choropleth: [
      { minRatio: 0, fill: '#E5E8E3', isDark: false, label: '0%' },
      { minRatio: 0.0001, fill: '#FCE0E4', isDark: false, label: '1–24%' },
      { minRatio: 0.25, fill: '#F4A3AE', isDark: false, label: '25–49%' },
      { minRatio: 0.5, fill: '#DE586B', isDark: true, label: '50–74%' },
      { minRatio: 0.75, fill: '#BE2E43', isDark: true, label: '75–99%' },
      { minRatio: 1, fill: '#881B2C', isDark: true, label: '100%' },
    ],
    shareVisited: '#F25C73',
    shareChoropleth: [
      { minRatio: 0, fill: '#423B52', isDark: true },
      { minRatio: 0.0001, fill: '#7D374D', isDark: true },
      { minRatio: 0.25, fill: '#B5405B', isDark: true },
      { minRatio: 0.5, fill: '#F25C73', isDark: true },
      { minRatio: 0.75, fill: '#FA8A9B', isDark: false },
      { minRatio: 1, fill: '#FFC2CB', isDark: false },
    ],
  },
  teal: {
    key: 'teal',
    label: 'Backwater Teal',
    primary: '#0F766E',
    primaryHover: '#0D5F59',
    selectedBorder: '#083D39',
    softBg: '#EFFBF9',
    softBorder: '#B2E4DE',
    choropleth: [
      { minRatio: 0, fill: '#E5E8E3', isDark: false, label: '0%' },
      { minRatio: 0.0001, fill: '#CCFBF1', isDark: false, label: '1–24%' },
      { minRatio: 0.25, fill: '#7CE3D4', isDark: false, label: '25–49%' },
      { minRatio: 0.5, fill: '#1FA396', isDark: true, label: '50–74%' },
      { minRatio: 0.75, fill: '#0F766E', isDark: true, label: '75–99%' },
      { minRatio: 1, fill: '#11504C', isDark: true, label: '100%' },
    ],
    shareVisited: '#1CC6B6',
    shareChoropleth: [
      { minRatio: 0, fill: '#423B52', isDark: true },
      { minRatio: 0.0001, fill: '#2B5B63', isDark: true },
      { minRatio: 0.25, fill: '#1D8B89', isDark: true },
      { minRatio: 0.5, fill: '#1CC6B6', isDark: false },
      { minRatio: 0.75, fill: '#6AE0D4', isDark: false },
      { minRatio: 1, fill: '#B3F2EC', isDark: false },
    ],
  },
  violet: {
    key: 'violet',
    label: 'Deccan Violet',
    primary: '#6D28D9',
    primaryHover: '#5B21B6',
    selectedBorder: '#3B0764',
    softBg: '#F5F3FF',
    softBorder: '#DDD6FE',
    choropleth: [
      { minRatio: 0, fill: '#E5E8E3', isDark: false, label: '0%' },
      { minRatio: 0.0001, fill: '#EDE9FE', isDark: false, label: '1–24%' },
      { minRatio: 0.25, fill: '#C4B5FD', isDark: false, label: '25–49%' },
      { minRatio: 0.5, fill: '#8B5CF6', isDark: true, label: '50–74%' },
      { minRatio: 0.75, fill: '#6D28D9', isDark: true, label: '75–99%' },
      { minRatio: 1, fill: '#4C1D95', isDark: true, label: '100%' },
    ],
    shareVisited: '#A678FF',
    shareChoropleth: [
      { minRatio: 0, fill: '#423B52', isDark: true },
      { minRatio: 0.0001, fill: '#5B3F85', isDark: true },
      { minRatio: 0.25, fill: '#7D54C4', isDark: true },
      { minRatio: 0.5, fill: '#A678FF', isDark: false },
      { minRatio: 0.75, fill: '#C6A8FF', isDark: false },
      { minRatio: 1, fill: '#E3D4FF', isDark: false },
    ],
  },
};

export const MAP_COLOR_LIST: MapColorTheme[] = [
  MAP_COLOR_THEMES.saffron,
  MAP_COLOR_THEMES.emerald,
  MAP_COLOR_THEMES.cobalt,
  MAP_COLOR_THEMES.crimson,
  MAP_COLOR_THEMES.teal,
  MAP_COLOR_THEMES.violet,
];

export function getMapTheme(key: MapColorKey | undefined): MapColorTheme {
  if (key && MAP_COLOR_THEMES[key]) return MAP_COLOR_THEMES[key];
  return MAP_COLOR_THEMES.saffron;
}

export function getDistrictCoverageStyle(
  visitedCount: number,
  totalCount: number,
  colorKey: MapColorKey
): { fill: string; isDark: boolean } {
  const theme = getMapTheme(colorKey);
  if (totalCount <= 0 || visitedCount <= 0) {
    return { fill: theme.choropleth[0].fill, isDark: theme.choropleth[0].isDark };
  }
  const ratio = visitedCount / totalCount;
  for (let i = theme.choropleth.length - 1; i >= 1; i--) {
    if (ratio >= theme.choropleth[i].minRatio) {
      return { fill: theme.choropleth[i].fill, isDark: theme.choropleth[i].isDark };
    }
  }
  return { fill: theme.choropleth[1].fill, isDark: theme.choropleth[1].isDark };
}

export function getShareCardFill(
  layerMode: 'state' | 'district',
  isStateVisited: boolean,
  visitedDistrictCount: number,
  totalDistrictCount: number,
  colorKey: MapColorKey
): { fill: string; isDark: boolean } {
  const theme = getMapTheme(colorKey);
  if (layerMode === 'state') {
    return isStateVisited
      ? { fill: theme.shareVisited, isDark: true }
      : { fill: '#423B52', isDark: true };
  }
  if (totalDistrictCount <= 0 || visitedDistrictCount <= 0) {
    return { fill: theme.shareChoropleth[0].fill, isDark: theme.shareChoropleth[0].isDark };
  }
  const ratio = visitedDistrictCount / totalDistrictCount;
  for (let i = theme.shareChoropleth.length - 1; i >= 1; i--) {
    if (ratio >= theme.shareChoropleth[i].minRatio) {
      return {
        fill: theme.shareChoropleth[i].fill,
        isDark: theme.shareChoropleth[i].isDark,
      };
    }
  }
  return { fill: theme.shareChoropleth[1].fill, isDark: theme.shareChoropleth[1].isDark };
}
