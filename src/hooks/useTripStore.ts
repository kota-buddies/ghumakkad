import { useCallback, useEffect, useState } from 'react';
import type { TripData, TripMode, TripSettings, TripStop } from '../types/trip';
import { newStop } from '../utils/tripPlaces';

const STORAGE_KEY = 'ghumakkad_trip_v2';

const sampleStop = (name: string, lat: number, lon: number, mode: TripMode | '') =>
  newStop({ query: name, name, country: 'IN', lat, lon, mode });

const defaultTrip = (): TripData => ({
  isSample: true,
  settings: {
    title: '',
    style: 'classic',
    shape: '9:16',
    speed: 1.8,
    unit: 'km',
    showDistance: true,
    showCities: true,
    showBorders: true,
  },
  stops: [
    sampleStop('Delhi', 28.652, 77.231, ''),
    sampleStop('Agra', 27.183, 78.017, 'train'),
    sampleStop('Jaipur', 26.92, 75.788, 'bus'),
    sampleStop('Udaipur', 24.571, 73.692, 'bus'),
    sampleStop('Mumbai', 19.073, 72.883, 'flight'),
    sampleStop('Goa', 15.39, 73.82, 'train'),
  ],
});

function loadTrip(): TripData {
  const base = defaultTrip();
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null') as Partial<TripData> | null;
    if (!saved || !Array.isArray(saved.stops)) return base;
    return {
      stops: saved.stops.map((s) => newStop(s)),
      settings: { ...base.settings, ...saved.settings },
      isSample: Boolean(saved.isSample),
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
    (stops: TripStop[]) => setTrip((prev) => ({ ...prev, stops, isSample: false })),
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
