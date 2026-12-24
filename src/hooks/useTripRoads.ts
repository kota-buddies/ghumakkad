import { useEffect, useMemo, useState } from 'react';
import type { TripStop } from '../types/trip';
import { defaultMode, isPlaced } from '../utils/tripPlaces';
import { fetchRoad, getRoad, usesRoads } from '../utils/tripRoads';

/** Fetches the trip's missing roads one by one. The returned number changes when a new one arrives. */
export function useTripRoads(stops: TripStop[]): number {
  const [version, setVersion] = useState(0);

  const missing = useMemo(() => {
    const placed = stops.filter(isPlaced);
    return placed
      .slice(1)
      .map((to, i) => ({ from: placed[i], to }))
      .filter(({ from, to }) => usesRoads(to.mode || defaultMode(from, to)) && getRoad(from, to) === undefined);
  }, [stops]);

  useEffect(() => {
    if (!missing.length) return;
    const abort = new AbortController();
    // Wait for a pause, so half-finished edits and drags don't send requests
    const timer = window.setTimeout(async () => {
      for (const { from, to } of missing) {
        try {
          await fetchRoad(from, to, abort.signal);
        } catch {
          return; // Offline or busy: the map falls back to an estimate
        }
        if (abort.signal.aborted) return;
        setVersion((v) => v + 1);
      }
    }, 500);
    return () => {
      window.clearTimeout(timer);
      abort.abort();
    };
  }, [missing]);

  return version;
}
