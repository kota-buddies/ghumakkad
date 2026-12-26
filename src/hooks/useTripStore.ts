import { useCallback, useEffect, useState } from 'react';
import type { TripData, TripSettings, TripStop } from '../types/trip';
import { newStop } from '../utils/tripPlaces';

/** From here up the map fills the window beside the list of places. */
export const WIDE_SCREEN = '(min-width: 768px)';
const STORAGE_KEY = 'ghumakkad_trip_v3';
/** From before the 3D map: its places are kept, its look and size are not. */
const OLD_KEY = 'ghumakkad_trip_v2';

/** Old spellings from the place list, since corrected; stops saved with them get the right name. */
const RENAMED: Record<string, string> = {
  Chittaurgarh: 'Chittorgarh',
  'Dehra Dun': 'Dehradun',
  Gurgaon: 'Gurugram',
  Bhubaneshwar: 'Bhubaneswar',
  Tanjore: 'Thanjavur',
  Kulu: 'Kullu',
  Allahabad: 'Prayagraj',
  'Naini Tal': 'Nainital',
  Darjiling: 'Darjeeling',
};
const fixName = (s: TripStop): TripStop =>
  s.country === 'IN' && RENAMED[s.name] ? { ...s, name: RENAMED[s.name], query: s.query === s.name ? RENAMED[s.name] : s.query } : s;

const defaultTrip = (): TripData => ({
  settings: {
    title: '',
    style: 'journal',
    shape: 'full', // Phones show this as 9:16
    speed: 1.8,
    unit: 'km',
    showDistance: true,
    showCities: true,
    showBorders: true,
    autoPhotos: true,
  },
  stops: [newStop(), newStop()],
});

function loadTrip(): TripData {
  const base = defaultTrip();
  try {
    const current = localStorage.getItem(STORAGE_KEY);
    const saved = JSON.parse(current ?? localStorage.getItem(OLD_KEY) ?? 'null') as
      | (Partial<TripData> & { isSample?: boolean })
      | null;
    if (!saved || !Array.isArray(saved.stops)) return base;
    return {
      // Visitors used to start with a sample trip. One that was never edited is not theirs, so it goes
      stops: saved.isSample ? base.stops : saved.stops.map((s) => fixName(newStop(s))),
      settings: current ? { ...base.settings, ...saved.settings } : { ...base.settings, title: saved.settings?.title ?? '' },
    };
  } catch {
    return base;
  }
}

export function useTripStore() {
  const [trip, setTrip] = useState<TripData>(loadTrip);
  const [history, setHistory] = useState<TripStop[][]>([]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(trip));
    } catch {
      // Ignore storage quota errors cleanly
    }
  }, [trip]);

  /** Remembers the current list so the next change can be undone. */
  const remember = useCallback(
    () => setHistory((h) => [...h.slice(-39), trip.stops]),
    [trip.stops]
  );

  const setStops = useCallback(
    (stops: TripStop[]) => setTrip((prev) => ({ ...prev, stops })),
    []
  );

  const undo = useCallback(() => {
    const previous = history[history.length - 1];
    if (!previous) return;
    setHistory(history.slice(0, -1));
    setTrip((prev) => ({ ...prev, stops: previous }));
  }, [history]);

  const updateSettings = useCallback(
    (patch: Partial<TripSettings>) =>
      setTrip((prev) => ({ ...prev, settings: { ...prev.settings, ...patch } })),
    []
  );

  return { trip, setStops, remember, undo, canUndo: history.length > 0, updateSettings };
}
