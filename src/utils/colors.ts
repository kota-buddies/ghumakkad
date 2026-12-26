import type { MapColorKey } from '../types/map';

/** My map: a white India on a bright page, so the one strong colour is where you've been. */
export const MAP_COLORS = {
  unvisitedFill: '#FFFFFF',
  strokeLight: '#D9C8A8',
  /** The sides of the raised land */
  side: '#E2CDA6',
  /** The same on the flat map, from the ground up */
  walls: ['#C9AF80', '#D9C296', '#E8D6B2'],
  shadow: '#5A3A14',
  strokeSelected: '#111915',
  labelDark: '#17302F',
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
  /** A brighter version for dark backgrounds */
  shareVisited: string;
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
      { minRatio: 0, fill: '#FFFFFF', isDark: false, label: '0%' },
      { minRatio: 0.0001, fill: '#FBCB9F', isDark: false, label: '1–24%' },
      { minRatio: 0.25, fill: '#F9B47E', isDark: false, label: '25–49%' },
      { minRatio: 0.5, fill: '#F08234', isDark: true, label: '50–74%' },
      { minRatio: 0.75, fill: '#D95D14', isDark: true, label: '75–99%' },
      { minRatio: 1, fill: '#A8410B', isDark: true, label: '100%' },
    ],
    shareVisited: '#EC6C1E',
  },
  emerald: {
    key: 'emerald',
    label: 'Forest Emerald',
    primary: '#079169',
    primaryHover: '#067856',
    selectedBorder: '#04503A',
    softBg: '#E8FAF3',
    softBorder: '#A6E6CF',
    choropleth: [
      { minRatio: 0, fill: '#FFFFFF', isDark: false, label: '0%' },
      { minRatio: 0.0001, fill: '#C4F0E0', isDark: false, label: '1–24%' },
      { minRatio: 0.25, fill: '#7EDDBB', isDark: false, label: '25–49%' },
      { minRatio: 0.5, fill: '#2BB48A', isDark: true, label: '50–74%' },
      { minRatio: 0.75, fill: '#079169', isDark: true, label: '75–99%' },
      { minRatio: 1, fill: '#05634A', isDark: true, label: '100%' },
    ],
    shareVisited: '#22B56B',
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
      { minRatio: 0, fill: '#FFFFFF', isDark: false, label: '0%' },
      { minRatio: 0.0001, fill: '#DBEAFE', isDark: false, label: '1–24%' },
      { minRatio: 0.25, fill: '#93C5FD', isDark: false, label: '25–49%' },
      { minRatio: 0.5, fill: '#3B82F6', isDark: true, label: '50–74%' },
      { minRatio: 0.75, fill: '#1D4ED8', isDark: true, label: '75–99%' },
      { minRatio: 1, fill: '#1E3A8A', isDark: true, label: '100%' },
    ],
    shareVisited: '#4B8BFF',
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
      { minRatio: 0, fill: '#FFFFFF', isDark: false, label: '0%' },
      { minRatio: 0.0001, fill: '#FCE0E4', isDark: false, label: '1–24%' },
      { minRatio: 0.25, fill: '#F4A3AE', isDark: false, label: '25–49%' },
      { minRatio: 0.5, fill: '#DE586B', isDark: true, label: '50–74%' },
      { minRatio: 0.75, fill: '#BE2E43', isDark: true, label: '75–99%' },
      { minRatio: 1, fill: '#881B2C', isDark: true, label: '100%' },
    ],
    shareVisited: '#F25C73',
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
      { minRatio: 0, fill: '#FFFFFF', isDark: false, label: '0%' },
      { minRatio: 0.0001, fill: '#CCFBF1', isDark: false, label: '1–24%' },
      { minRatio: 0.25, fill: '#7CE3D4', isDark: false, label: '25–49%' },
      { minRatio: 0.5, fill: '#1FA396', isDark: true, label: '50–74%' },
      { minRatio: 0.75, fill: '#0F766E', isDark: true, label: '75–99%' },
      { minRatio: 1, fill: '#11504C', isDark: true, label: '100%' },
    ],
    shareVisited: '#1CC6B6',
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
      { minRatio: 0, fill: '#FFFFFF', isDark: false, label: '0%' },
      { minRatio: 0.0001, fill: '#EDE9FE', isDark: false, label: '1–24%' },
      { minRatio: 0.25, fill: '#C4B5FD', isDark: false, label: '25–49%' },
      { minRatio: 0.5, fill: '#8B5CF6', isDark: true, label: '50–74%' },
      { minRatio: 0.75, fill: '#6D28D9', isDark: true, label: '75–99%' },
      { minRatio: 1, fill: '#4C1D95', isDark: true, label: '100%' },
    ],
    shareVisited: '#A678FF',
  },
  bubblegum: {
    key: 'bubblegum',
    label: 'Gen Z Bubblegum',
    primary: '#F0509A',
    primaryHover: '#DB3B86',
    selectedBorder: '#8C1F55',
    softBg: '#FFF0F7',
    softBorder: '#FFC6E0',
    choropleth: [
      { minRatio: 0, fill: '#FFFFFF', isDark: false, label: '0%' },
      { minRatio: 0.0001, fill: '#FFE6F2', isDark: false, label: '1–24%' },
      { minRatio: 0.25, fill: '#FFC4DF', isDark: false, label: '25–49%' },
      { minRatio: 0.5, fill: '#FF94C4', isDark: false, label: '50–74%' },
      { minRatio: 0.75, fill: '#F0509A', isDark: true, label: '75–99%' },
      { minRatio: 1, fill: '#B8317A', isDark: true, label: '100%' },
    ],
    shareVisited: '#FF7AB8',
  },
};

export const MAP_COLOR_LIST: MapColorTheme[] = [
  MAP_COLOR_THEMES.saffron,
  MAP_COLOR_THEMES.emerald,
  MAP_COLOR_THEMES.cobalt,
  MAP_COLOR_THEMES.crimson,
  MAP_COLOR_THEMES.teal,
  MAP_COLOR_THEMES.violet,
  MAP_COLOR_THEMES.bubblegum,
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
