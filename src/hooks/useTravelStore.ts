import { useCallback, useEffect, useState } from 'react';
import type { MapColorKey, MapLayerMode, TravelStoreData, UserProfile } from '../types/map';
import { MAP_COLOR_THEMES } from '../utils/colors';

// The app's first name stays in the storage keys, so nobody loses their saved places
const STORAGE_KEY = 'ghumakkad_travel_data_v1';

const DEFAULT_DATA: TravelStoreData = {
  visitedStates: {},
  visitedDistricts: {},
  stateNotes: {},
  districtNotes: {},
  layerMode: 'state',
  showNames: true,
  profile: {
    name: 'Traveller',
    mapColor: 'saffron',
    visitedColor: 'emerald',
  },
};

function isValidMapColor(value: unknown): value is MapColorKey {
  return typeof value === 'string' && value in MAP_COLOR_THEMES;
}

function loadInitialStore(): TravelStoreData {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_DATA;
    const parsed = JSON.parse(raw) as Partial<TravelStoreData> & {
      profile?: { name?: string; mapColor?: unknown; visitedColor?: unknown };
    };
    return {
      visitedStates:
        parsed.visitedStates && typeof parsed.visitedStates === 'object'
          ? parsed.visitedStates
          : {},
      visitedDistricts:
        parsed.visitedDistricts && typeof parsed.visitedDistricts === 'object'
          ? parsed.visitedDistricts
          : {},
      stateNotes:
        parsed.stateNotes && typeof parsed.stateNotes === 'object' ? parsed.stateNotes : {},
      districtNotes:
        parsed.districtNotes && typeof parsed.districtNotes === 'object'
          ? parsed.districtNotes
          : {},
      layerMode: parsed.layerMode === 'district' ? 'district' : 'state',
      showNames: typeof parsed.showNames === 'boolean' ? parsed.showNames : true,
      profile: {
        name: parsed.profile?.name?.trim() || DEFAULT_DATA.profile.name,
        mapColor: isValidMapColor(parsed.profile?.mapColor)
          ? parsed.profile.mapColor
          : DEFAULT_DATA.profile.mapColor,
        visitedColor: isValidMapColor(parsed.profile?.visitedColor)
          ? parsed.profile.visitedColor
          : isValidMapColor(parsed.profile?.mapColor) && parsed.profile.mapColor !== DEFAULT_DATA.profile.mapColor
          ? parsed.profile.mapColor
          : DEFAULT_DATA.profile.visitedColor,
      },
    };
  } catch {
    return DEFAULT_DATA;
  }
}

export function useTravelStore() {
  const [data, setData] = useState<TravelStoreData>(loadInitialStore);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
    } catch {
      // Ignore storage quota errors cleanly
    }
  }, [data]);

  /**
   * Direct tap/click toggle on the State layer:
   * First tap colors the state; tapping again uncolors it.
   */
  const toggleStateVisited = useCallback((stateId: string) => {
    setData((prev) => {
      const next = { ...prev.visitedStates };
      if (next[stateId]) {
        delete next[stateId];
      } else {
        next[stateId] = true;
      }
      return { ...prev, visitedStates: next };
    });
  }, []);

  /**
   * Direct tap/click toggle on a District:
   * Coloring any district automatically marks its parent state visited as well.
   */
  const toggleDistrictVisited = useCallback((districtId: string, stateId?: string) => {
    setData((prev) => {
      const nextDistricts = { ...prev.visitedDistricts };
      const nextStates = { ...prev.visitedStates };
      const willColor = !nextDistricts[districtId];

      if (willColor) {
        nextDistricts[districtId] = true;
        if (stateId) {
          nextStates[stateId] = true;
        }
      } else {
        delete nextDistricts[districtId];
      }

      return {
        ...prev,
        visitedDistricts: nextDistricts,
        visitedStates: nextStates,
      };
    });
  }, []);

  const setStateNote = useCallback((stateId: string, note: string) => {
    setData((prev) => {
      const next = { ...prev.stateNotes };
      if (note.trim().length === 0) {
        delete next[stateId];
      } else {
        next[stateId] = note;
      }
      return { ...prev, stateNotes: next };
    });
  }, []);

  const setDistrictNote = useCallback((districtId: string, note: string) => {
    setData((prev) => {
      const next = { ...prev.districtNotes };
      if (note.trim().length === 0) {
        delete next[districtId];
      } else {
        next[districtId] = note;
      }
      return { ...prev, districtNotes: next };
    });
  }, []);

  const setLayerMode = useCallback((layerMode: MapLayerMode) => {
    setData((prev) => (prev.layerMode === layerMode ? prev : { ...prev, layerMode }));
  }, []);

  const toggleShowNames = useCallback(() => {
    setData((prev) => ({ ...prev, showNames: !prev.showNames }));
  }, []);

  const updateProfile = useCallback((patch: Partial<UserProfile>) => {
    setData((prev) => ({
      ...prev,
      profile: {
        ...prev.profile,
        ...patch,
      },
    }));
  }, []);

  const resetAllMap = useCallback(() => {
    setData((prev) => ({
      ...prev,
      visitedStates: {},
      visitedDistricts: {},
    }));
  }, []);

  const resetStateDistricts = useCallback((districtIds: string[]) => {
    setData((prev) => {
      const next = { ...prev.visitedDistricts };
      for (const id of districtIds) {
        delete next[id];
      }
      return {
        ...prev,
        visitedDistricts: next,
      };
    });
  }, []);

  const restoreVisited = useCallback(
    (visitedStates: Record<string, boolean>, visitedDistricts: Record<string, boolean>) => {
      setData((prev) => ({
        ...prev,
        visitedStates,
        visitedDistricts,
      }));
    },
    []
  );

  return {
    data,
    toggleStateVisited,
    toggleDistrictVisited,
    setStateNote,
    setDistrictNote,
    setLayerMode,
    toggleShowNames,
    updateProfile,
    resetAllMap,
    resetStateDistricts,
    restoreVisited,
  };
}
