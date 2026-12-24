export type TripMode = 'flight' | 'train' | 'bus' | 'car' | 'bike' | 'boat' | 'walk';
export type TripStyleKey = 'classic' | 'atlas' | 'green' | 'night' | 'rose' | 'paper';
export type TripShape = '9:16' | '4:5' | '1:1' | '16:9';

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
}

export interface TripData {
  stops: TripStop[];
  settings: TripSettings;
  isSample: boolean;
}

export const TRIP_MODES: Array<{ key: TripMode; label: string }> = [
  { key: 'flight', label: 'Flight' },
  { key: 'train', label: 'Train' },
  { key: 'bus', label: 'Bus' },
  { key: 'car', label: 'Car' },
  { key: 'bike', label: 'Bike' },
  { key: 'boat', label: 'Boat' },
  { key: 'walk', label: 'Walk' },
];

export const TRIP_SHAPES: Record<TripShape, { label: string; width: number; height: number }> = {
  '9:16': { label: 'Reel or Story', width: 1080, height: 1920 },
  '4:5': { label: 'Post (4:5)', width: 1080, height: 1350 },
  '1:1': { label: 'Square', width: 1080, height: 1080 },
  '16:9': { label: 'Wide', width: 1920, height: 1080 },
};
