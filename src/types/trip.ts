export type TripMode = 'flight' | 'helicopter' | 'train' | 'bus' | 'car' | 'bike' | 'boat' | 'walk';
export type TripStyleKey = 'journal' | 'classic' | 'atlas' | 'green' | 'night' | 'rose' | 'paper' | 'genz';
/** 'full' takes the shape of the window; it is only offered on wide screens. */
export type TripShape = 'full' | '16:9' | '4:3' | '1:1' | '4:5' | '9:16';
export interface TripSize {
  width: number;
  height: number;
}

export interface TripStop {
  id: string;
  /** What the user typed, kept so an unknown place can be corrected. */
  query: string;
  name: string;
  /** ISO country code; empty when placed by coordinates. */
  country: string;
  lat: number | null;
  lon: number | null;
  /** How the traveller got here. Empty means "pick a default from the distance". */
  mode: TripMode | '';
}

export type PlacedStop = TripStop & { lat: number; lon: number };

export interface TripSettings {
  title: string;
  style: TripStyleKey;
  shape: TripShape;
  /** 1 is a calm pace; higher is faster. */
  speed: number;
  unit: 'km' | 'mi';
  showDistance: boolean;
  showCities: boolean;
  showBorders: boolean;
  /** Stops without a photo of their own get one from Wikipedia */
  autoPhotos: boolean;
}

export interface TripData {
  stops: TripStop[];
  settings: TripSettings;
}

export const TRIP_MODES: Array<{ key: TripMode; label: string; /** Shown once picked, where the box is narrow. */ short?: string }> = [
  { key: 'flight', label: 'Flight' },
  { key: 'helicopter', label: 'Helicopter', short: 'Heli' },
  { key: 'train', label: 'Train' },
  { key: 'bus', label: 'Bus' },
  { key: 'car', label: 'Car' },
  { key: 'bike', label: 'Bike' },
  { key: 'boat', label: 'Boat' },
  { key: 'walk', label: 'Walk' },
];

export const TRIP_SHAPES: Record<Exclude<TripShape, 'full'>, TripSize & { hint: string }> = {
  '16:9': { hint: 'Wide, for YouTube and laptops', width: 1920, height: 1080 },
  '4:3': { hint: 'Classic screen', width: 1440, height: 1080 },
  '1:1': { hint: 'Square post', width: 1080, height: 1080 },
  '4:5': { hint: 'Tall post', width: 1080, height: 1350 },
  '9:16': { hint: 'Reel, Story or Short', width: 1080, height: 1920 },
};

/** The video size for a given space on screen: as large as 1080p allows, in even numbers for the encoder. */
export function fullSize(width: number, height: number): TripSize {
  const ratio = Math.max(0.5, Math.min(2.4, width / Math.max(1, height)));
  const even = (n: number) => Math.round(n / 2) * 2;
  if (ratio >= 16 / 9) return { width: 1920, height: even(1920 / ratio) };
  if (ratio >= 1) return { width: even(1080 * ratio), height: 1080 };
  return ratio >= 9 / 16 ? { width: 1080, height: even(1080 / ratio) } : { width: even(1920 * ratio), height: 1920 };
}
