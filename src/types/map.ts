import type { Feature, Geometry, MultiPolygon, Polygon } from 'geojson';

export type MapLayerMode = 'state' | 'district';
export type MapColorKey = 'saffron' | 'emerald' | 'cobalt' | 'crimson' | 'violet' | 'teal' | 'bubblegum';

export interface StateProperties {
  id: string;
  lgd: number;
  name: string;
  code: string;
  isUT: boolean;
}

export interface DistrictProperties {
  id: string;
  lgd: number;
  name: string;
  shortCode: string;
  stateName: string;
  stateLgd: number;
  stateId: string;
}

export type StateFeature = Feature<Polygon | MultiPolygon, StateProperties>;
export type DistrictFeature = Feature<Polygon | MultiPolygon, DistrictProperties>;

export interface ProjectedLabelAnchor {
  x: number;
  y: number;
  maxRadius: number;
  bboxWidth: number;
  bboxHeight: number;
  area: number;
}

export interface ProjectedRegion {
  id: string;
  name: string;
  shortCode: string;
  pathD: string;
  anchor: ProjectedLabelAnchor;
  isUT?: boolean;
  stateId?: string;
}

export interface IndiaMapDataset {
  states: StateFeature[];
  districts: DistrictFeature[];
  statesById: Record<string, StateFeature>;
  districtsByStateId: Record<string, DistrictFeature[]>;
  totalStates: number;
  totalDistricts: number;
  datasetYearLabel: string;
  datasetSourceLabel: string;
}

export interface UserProfile {
  name: string;
  mapColor: MapColorKey;
  /** Colour of visited places on My map. Set together with mapColor once the user picks one. */
  visitedColor: MapColorKey;
}

export interface TravelStoreData {
  visitedStates: Record<string, boolean>;
  visitedDistricts: Record<string, boolean>;
  stateNotes: Record<string, string>;
  districtNotes: Record<string, string>;
  layerMode: MapLayerMode;
  showNames: boolean;
  profile: UserProfile;
}

export type GenericPolygonGeometry = Geometry;
