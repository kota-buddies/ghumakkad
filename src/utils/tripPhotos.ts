import { useSyncExternalStore } from 'react';
import type { TripStop } from '../types/trip';
import { countryName, distanceKm, isPlaced } from './tripPlaces';

/*
 * One photo per trip stop, keyed by stop id. Kept in this browser's IndexedDB (photos are too big for
 * localStorage) and never uploaded. Decoded copies stay in memory so every video frame can draw them.
 *
 * Stops without a photo of their own get one from Wikipedia: the lead image of the article about the
 * place. Only the place's name, country and coordinates are sent. Those are kept under "auto:" keys.
 */
const DB_NAME = 'ghumakkad_photos';
const STORE = 'photos';
/** Longest side of a saved photo; plenty for a 1080p video. */
const MAX_SIDE = 1200;

const bitmaps = new Map<string, ImageBitmap>();
const urls = new Map<string, string>();
const listeners = new Set<() => void>();
let version = 0;

function bump() {
  version++;
  listeners.forEach((l) => l());
}

let opening: Promise<IDBDatabase> | null = null;
function db(): Promise<IDBDatabase> {
  opening ??= new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return opening;
}

async function run<T>(mode: IDBTransactionMode, act: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const store = (await db()).transaction(STORE, mode).objectStore(STORE);
  return new Promise((resolve, reject) => {
    const req = act(store);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

/** Scales the photo down and re-encodes it as JPEG, which also drops its location and camera details. */
async function shrink(file: Blob): Promise<Blob> {
  const image = await createImageBitmap(file);
  const k = Math.min(1, MAX_SIDE / Math.max(image.width, image.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(image.width * k);
  canvas.height = Math.round(image.height * k);
  canvas.getContext('2d')!.drawImage(image, 0, 0, canvas.width, canvas.height);
  image.close();
  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Could not read the photo'))), 'image/jpeg', 0.85)
  );
}

async function keep(id: string, blob: Blob) {
  const bitmap = await createImageBitmap(blob);
  forget(id);
  bitmaps.set(id, bitmap);
  urls.set(id, URL.createObjectURL(blob));
}

function forget(id: string) {
  bitmaps.get(id)?.close();
  bitmaps.delete(id);
  const url = urls.get(id);
  if (url) URL.revokeObjectURL(url);
  urls.delete(id);
}

/** Bumped when the way photos are chosen changes, so old picks are found again (and the old ones deleted). */
const AUTO = 'auto4:';
const autoKey = (stop: TripStop) => `${AUTO}${stop.lat!.toFixed(3)},${stop.lon!.toFixed(3)}`;
/** Lookups done this visit, found or not, so each place is asked about once. */
const asked = new Set<string>();
let queue: Promise<void> = Promise.resolve();

const WIKI = 'https://en.wikipedia.org/w/api.php?action=query&format=json&origin=*&prop=pageimages%7Ccoordinates&piprop=thumbnail&pithumbsize=1000&pilicense=free';
/**
 * Hand-picked photos for places whose Wikipedia photo isn't the view people go for. Keyed by the
 * place's name in lower case; values are direct Wikimedia image links (redirecting ones fail CORS).
 */
const PICKS: Record<string, string> = {
  // Sunset sky over the hills from Mussoorie ("Sunset at Queen of Hills"). Hrishal, CC BY-SA 4.0
  mussoorie: 'https://upload.wikimedia.org/wikipedia/commons/thumb/d/dd/Sunset_at_Queen_of_Hills.JPG/960px-Sunset_at_Queen_of_Hills.JPG',
};

/** Articles about a place's best-known sight, like "Kedarnath Temple"; their photo beats the town's. */
const LANDMARK = /\b(temple|mandir|dham|fort|palace|lake|beach|falls|waterfall|monastery|gompa|stupa|mosque|masjid|dargah|church|cathedral|basilica|gurdwara|gurudwara|castle|tower|caves?|valley|dam|gate|ghats?|pass|glacier|tomb|mahal)\b/i;
/** An article this far from the stop is about some other place of the same name. */
const NEAR_KM = 80;

interface WikiPage {
  index?: number;
  title?: string;
  thumbnail?: { source: string };
  coordinates?: Array<{ lat: number; lon: number }>;
}

async function wikiPhoto(stop: TripStop & { lat: number; lon: number }): Promise<string | null> {
  const pick = (pages: WikiPage[], needCoords: boolean) => {
    for (const p of pages.sort((a, b) => (a.index ?? 0) - (b.index ?? 0))) {
      const src = p.thumbnail?.source;
      // Locator maps, flags and logos are drawings, not photos
      if (!src || /\.svg/i.test(src)) continue;
      const at = p.coordinates?.[0];
      if (at ? distanceKm(at, stop) > NEAR_KM : needCoords) continue;
      return src;
    }
    return null;
  };
  const ask = async (query: string) => {
    const res = await fetch(`${WIKI}&${query}`);
    if (!res.ok) return [];
    const data = (await res.json()) as { query?: { pages?: Record<string, WikiPage> } };
    return Object.values(data.query?.pages ?? {});
  };
  const picked = PICKS[stop.name.toLowerCase()];
  if (picked) return picked;
  const words = [stop.name, stop.country && countryName(stop.country)].filter(Boolean).join(' ');
  if (words) {
    const pages = await ask(`generator=search&gsrlimit=10&gsrsearch=${encodeURIComponent(words)}`);
    // First choice: a landmark named after the place ("Kedarnath Temple", "Leh Palace"). Many have no
    // coordinates, so the name has to match exactly at the start
    const name = stop.name.toLowerCase();
    const sights = pages.filter((p) => {
      const title = (p.title ?? '').toLowerCase();
      return title.startsWith(`${name} `) && !title.includes('(') && LANDMARK.test(title.slice(name.length));
    });
    const town = pick(pages, true);
    // A town photo that already shows a sight (Agra's Taj Mahal) stays; a plain view gives way to the sight
    const townShowsSight = town && LANDMARK.test(decodeURIComponent(town.split('?')[0].split('/').pop() ?? '').replace(/[_,()]/g, ' '));
    const found = (townShowsSight ? town : pick(sights, false)) ?? town;
    if (found) return found;
  }
  // Nothing by name: the nearest article with a photo
  return pick(await ask(`generator=geosearch&ggslimit=10&ggsradius=10000&ggscoord=${stop.lat}%7C${stop.lon}`), false);
}

async function fetchAuto(key: string, stop: TripStop & { lat: number; lon: number }) {
  try {
    let blob = (await run('readonly', (s) => s.get(key)).catch(() => undefined)) as Blob | undefined;
    if (!blob) {
      const src = await wikiPhoto(stop);
      if (!src) return;
      const res = await fetch(src);
      if (!res.ok) return;
      blob = await shrink(await res.blob());
      const saved = blob;
      await run('readwrite', (s) => s.put(saved, key)).catch(() => undefined);
    }
    await keep(key, blob);
    bump();
  } catch {
    // Offline, or no usable photo: the card simply has none
  }
}

/** Starts finding photos for placed stops that have none of their own. Safe to call on every change. */
export function findAutoPhotos(stops: TripStop[]): void {
  for (const stop of stops) {
    if (!isPlaced(stop) || bitmaps.has(stop.id)) continue;
    const key = autoKey(stop);
    if (asked.has(key)) continue;
    asked.add(key);
    // One at a time, to go easy on Wikipedia
    queue = queue.then(() => fetchAuto(key, stop));
  }
}

/** Loads saved photos, deleting those of stops that no longer exist. */
export async function loadPhotos(stopIds: string[]): Promise<void> {
  try {
    const keys = (await run('readonly', (s) => s.getAllKeys())) as string[];
    const wanted = new Set(stopIds);
    for (const id of keys) {
      if (id.startsWith(AUTO)) continue; // Loaded when a stop asks for it
      if (!wanted.has(id)) {
        await run('readwrite', (s) => s.delete(id));
        continue;
      }
      const blob = (await run('readonly', (s) => s.get(id))) as Blob | undefined;
      if (blob) await keep(id, blob);
    }
    bump();
  } catch {
    // Private browsing can block IndexedDB; the trip still works without photos
  }
}

export async function savePhoto(id: string, file: File): Promise<void> {
  const blob = await shrink(file);
  await keep(id, blob);
  bump();
  try {
    await run('readwrite', (s) => s.put(blob, id));
  } catch {
    // Shown for this visit even if it couldn't be saved
  }
}

export async function removePhoto(id: string): Promise<void> {
  forget(id);
  bump();
  try {
    await run('readwrite', (s) => s.delete(id));
  } catch {
    // Nothing saved to remove
  }
}

export interface StopPhoto {
  image: ImageBitmap;
  url: string;
  /** Found on Wikipedia rather than added by the traveller */
  auto: boolean;
}

/** The traveller's own photo of a stop, else the one found for its place (when `auto` is on). */
export function photoFor(stop: TripStop, auto = true): StopPhoto | undefined {
  const own = bitmaps.get(stop.id);
  if (own) return { image: own, url: urls.get(stop.id)!, auto: false };
  if (!auto || !isPlaced(stop)) return undefined;
  const key = autoKey(stop);
  const found = bitmaps.get(key);
  return found ? { image: found, url: urls.get(key)!, auto: true } : undefined;
}

/** Changes whenever a photo is added or removed, so React redraws. */
export function usePhotosVersion(): number {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => version
  );
}
