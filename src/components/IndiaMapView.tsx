import React, { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { Check, RotateCcw } from 'lucide-react';
import type {
  IndiaMapDataset,
  MapLayerMode,
  ProjectedRegion,
  UserProfile,
} from '../types/map';
import {
  MAP_COLORS,
  getDistrictCoverageStyle,
  getMapTheme,
} from '../utils/colors';
import { WIDE_SCREEN } from '../hooks/useTripStore';
import { projectFeaturesToSvg } from '../utils/indiaMapData';
import type { AppView } from './AppHeader';
import { AppHeader } from './AppHeader';
import { DistrictStatesPanel, PlaceChecklist, type ChecklistItem } from './PlaceChecklist';
import { ProgressCard } from './ProgressCard';
import { ZoomableMapCanvas, type RegionStyleInfo } from './ZoomableMapCanvas';

const INDIA_VB_W = 580;
const INDIA_VB_H = 660;
/** The list beside the map, on wide screens. */
const PANEL_W = 380;
const WIDE = window.matchMedia('(min-width: 768px)');

interface IndiaMapViewProps {
  dataset: IndiaMapDataset;
  layerMode: MapLayerMode;
  showNames: boolean;
  visitedStates: Record<string, boolean>;
  visitedDistricts: Record<string, boolean>;
  stateNotes: Record<string, string>;
  districtNotes: Record<string, string>;
  profile: UserProfile;
  onChangeLayerMode: (mode: MapLayerMode) => void;
  onToggleShowNames: () => void;
  onToggleStateVisited: (stateId: string) => void;
  onToggleDistrictVisited: (districtId: string, stateId?: string) => void;
  onOpenStateDetail: (stateId: string) => void;
  onOpenShareCard: () => void;
  onOpenProfile: () => void;
  onChangeView: (view: AppView) => void;
  onResetAllMap: () => void;
  onRestoreVisited: (
    visitedStates: Record<string, boolean>,
    visitedDistricts: Record<string, boolean>
  ) => void;
}

export const IndiaMapView: React.FC<IndiaMapViewProps> = ({
  dataset,
  layerMode,
  showNames,
  visitedStates,
  visitedDistricts,
  stateNotes,
  districtNotes,
  profile,
  onChangeLayerMode,
  onToggleShowNames,
  onToggleStateVisited,
  onToggleDistrictVisited,
  onOpenStateDetail,
  onOpenShareCard,
  onOpenProfile,
  onChangeView,
  onResetAllMap,
  onRestoreVisited,
}) => {
  const [recentStateId, setRecentStateId] = useState<string | null>(null);
  const [toast, setToast] = useState<
    | { kind: 'toggle'; name: string; visited: boolean }
    | {
        kind: 'reset';
        prevStates: Record<string, boolean>;
        prevDistricts: Record<string, boolean>;
      }
    | null
  >(null);
  const toastTimerRef = useRef<number | null>(null);
  const [startOpen] = useState(() => window.matchMedia(WIDE_SCREEN).matches);

  const theme = useMemo(() => getMapTheme(profile.mapColor), [profile.mapColor]);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    };
  }, []);

  // Project all 36 India states/UTs once with polylabel anchors
  const projectedStates = useMemo(
    () => projectFeaturesToSvg(dataset.states, INDIA_VB_W, INDIA_VB_H, 16),
    [dataset.states]
  );

  const wide = useSyncExternalStore(
    (changed) => {
      WIDE.addEventListener('change', changed);
      return () => WIDE.removeEventListener('change', changed);
    },
    () => WIDE.matches
  );

  // State-mode counts (from visitedStates)
  const visitedStatesCount = useMemo(
    () => dataset.states.filter((s) => Boolean(visitedStates[s.properties.id])).length,
    [dataset.states, visitedStates]
  );

  // District-mode counts (strictly derived from visitedDistricts so state & district numbers stay 100% synchronous)
  const visitedDistrictsCount = useMemo(
    () => dataset.districts.filter((d) => Boolean(visitedDistricts[d.properties.id])).length,
    [dataset.districts, visitedDistricts]
  );

  const districtCountsByState = useMemo(() => {
    const map: Record<string, { visited: number; total: number }> = {};
    for (const st of dataset.states) {
      const list = dataset.districtsByStateId[st.properties.id] ?? [];
      let visited = 0;
      for (const dt of list) {
        if (visitedDistricts[dt.properties.id]) visited++;
      }
      map[st.properties.id] = { visited, total: list.length };
    }
    return map;
  }, [dataset.states, dataset.districtsByStateId, visitedDistricts]);

  const statesCoveredByDistrictsCount = useMemo(
    () =>
      dataset.states.filter(
        (st) => (districtCountsByState[st.properties.id]?.visited ?? 0) > 0
      ).length,
    [dataset.states, districtCountsByState]
  );

  // Highlight states that hold any saved memory (state note or any district note)
  const notedStateIds = useMemo(() => {
    const map: Record<string, boolean> = {};
    for (const st of dataset.states) {
      const stId = st.properties.id;
      if (stateNotes[stId]?.trim()) {
        map[stId] = true;
        continue;
      }
      const dts = dataset.districtsByStateId[stId] ?? [];
      if (dts.some((d) => Boolean(districtNotes[d.properties.id]?.trim()))) {
        map[stId] = true;
      }
    }
    return map;
  }, [dataset.states, dataset.districtsByStateId, stateNotes, districtNotes]);

  const statePercent =
    dataset.totalStates > 0
      ? Math.round((visitedStatesCount / dataset.totalStates) * 100)
      : 0;
  const districtPercent =
    dataset.totalDistricts > 0
      ? Math.round((visitedDistrictsCount / dataset.totalDistricts) * 100)
      : 0;
  const districtStatesPercent =
    dataset.totalStates > 0
      ? Math.round((statesCoveredByDistrictsCount / dataset.totalStates) * 100)
      : 0;

  const getRegionStyle = useCallback(
    (region: ProjectedRegion): RegionStyleInfo => {
      if (layerMode === 'state') {
        const isVisited = Boolean(visitedStates[region.id]);
        return {
          fill: isVisited ? theme.primary : MAP_COLORS.unvisitedFill,
          isDark: isVisited,
          raised: isVisited ? theme.choropleth[5].fill : undefined,
        };
      }
      const counts = districtCountsByState[region.id] ?? { visited: 0, total: 0 };
      return {
        ...getDistrictCoverageStyle(counts.visited, counts.total, profile.mapColor),
        raised: counts.visited ? theme.choropleth[5].fill : undefined,
      };
    },
    [layerMode, visitedStates, districtCountsByState, theme, profile.mapColor]
  );

  /**
   * Direct tap-to-color:
   * - By state: single tap immediately colors (or uncolors) the state — never navigates away.
   * - By district: single tap opens that state's District Detail map directly.
   */
  const handleRegionTap = useCallback(
    (region: ProjectedRegion) => {
      if (layerMode === 'district') {
        onOpenStateDetail(region.id);
        return;
      }

      const willBeVisited = !visitedStates[region.id];
      onToggleStateVisited(region.id);
      setRecentStateId(region.id);
      setToast({ kind: 'toggle', name: region.name, visited: willBeVisited });

      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
      toastTimerRef.current = window.setTimeout(() => {
        setToast(null);
      }, 1700);
    },
    [layerMode, visitedStates, onToggleStateVisited, onOpenStateDetail]
  );

  // Checklist under the progress bar: same toggle, toast and highlight as tapping the map
  const stateChecklistItems = useMemo<ChecklistItem[]>(
    () =>
      dataset.states.map((s) => ({
        id: s.properties.id,
        name: s.properties.name,
        visited: Boolean(visitedStates[s.properties.id]),
        group: s.properties.isUT ? 'Union territories' : 'States',
      })),
    [dataset.states, visitedStates]
  );

  const handleChecklistStateToggle = useCallback(
    (stateId: string) => {
      const region = projectedStates.find((r) => r.id === stateId);
      if (region) handleRegionTap(region);
    },
    [projectedStates, handleRegionTap]
  );

  const handleInstantReset = useCallback(() => {
    const prevStates = { ...visitedStates };
    const prevDistricts = { ...visitedDistricts };
    onResetAllMap();
    setRecentStateId(null);
    setToast({ kind: 'reset', prevStates, prevDistricts });

    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => {
      setToast(null);
    }, 3500);
  }, [visitedStates, visitedDistricts, onResetAllMap]);

  return (
    <div className="min-h-screen md:h-svh flex flex-col map-page text-[#111915]">
      <AppHeader
        view="map"
        onChangeView={onChangeView}
        profileName={profile.name}
        onOpenProfile={onOpenProfile}
        onShare={onOpenShareCard}
        shareLabel="Share my map"
        shareColor={theme.primary}
      />

      <main className="relative flex-1 min-h-0 w-full flex flex-col md:flex-row">
        {/* Progress and checklist */}
        <div className="flex flex-col gap-3 min-w-0 px-4 py-4 md:relative md:z-10 md:w-[380px] md:shrink-0 md:overflow-y-auto subtle-scroll">
          {/* Mode Switcher */}
          <div
            role="tablist"
            aria-label="Map layer mode"
            className="grid grid-cols-2 p-1 rounded-xl bg-white/70"
          >
            <button
              type="button"
              role="tab"
              aria-selected={layerMode === 'state'}
              onClick={() => onChangeLayerMode('state')}
              style={layerMode === 'state' ? { backgroundColor: theme.primary } : undefined}
              className={`px-4 h-10 rounded-lg text-xs sm:text-sm font-semibold transition-all whitespace-nowrap shrink-0 cursor-pointer ${
                layerMode === 'state'
                  ? 'text-white shadow-sm'
                  : 'text-[#5E5340] hover:text-[#111915]'
              }`}
            >
              By state
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={layerMode === 'district'}
              onClick={() => onChangeLayerMode('district')}
              style={layerMode === 'district' ? { backgroundColor: theme.primary } : undefined}
              className={`px-4 h-10 rounded-lg text-xs sm:text-sm font-semibold transition-all whitespace-nowrap shrink-0 cursor-pointer ${
                layerMode === 'district'
                  ? 'text-white shadow-sm'
                  : 'text-[#5E5340] hover:text-[#111915]'
              }`}
            >
              By district
            </button>
          </div>

        {/* Crisp 1-line mode instruction */}
        <p className="text-xs font-medium text-[#5E5340] px-1 md:px-3 md:py-2 md:rounded-xl md:bg-white/90">
          {layerMode === 'state'
            ? 'Tap any state or UT to color it visited, or tap again to uncolor.'
            : 'Tap any state to open its district map and color districts inside.'}
        </p>

        {/* Progress Card — Strictly synchronous to the active mode */}
        {layerMode === 'state' ? (
          <ProgressCard
            primaryLabel={`${visitedStatesCount} of ${dataset.totalStates} states & UTs`}
            percentage={statePercent}
            accentColor={theme.primary}
            ariaLabel="States and UTs visited progress"
            defaultOpen={startOpen}
            panelToggleLabel="Show states and UTs list"
            panel={
              <PlaceChecklist
                items={stateChecklistItems}
                theme={theme}
                onToggle={handleChecklistStateToggle}
                groupOrder={['States', 'Union territories']}
                emptyVisitedText="Nothing marked yet. Tap a state on the map or here."
                allDoneText="You've been to every state and UT!"
              />
            }
          />
        ) : (
          <ProgressCard
            primaryLabel={`${visitedDistrictsCount} of ${dataset.totalDistricts} districts`}
            secondaryLabel={`${statesCoveredByDistrictsCount} of ${dataset.totalStates} states & UTs (${districtStatesPercent}%)`}
            percentage={districtPercent}
            accentColor={theme.primary}
            ariaLabel="Districts visited progress"
            defaultOpen={startOpen}
            panelToggleLabel="Show districts by state"
            panel={
              <DistrictStatesPanel
                dataset={dataset}
                visitedDistricts={visitedDistricts}
                countsByState={districtCountsByState}
                theme={theme}
                onOpenState={onOpenStateDetail}
                onToggleDistrict={onToggleDistrictVisited}
              />
            }
          />
        )}

        {/* Dataset Timestamp Footer */}
        <div className="hidden md:block text-[11px] text-[#5E5340] px-3 py-2 rounded-xl bg-white/90">
          <p>Official India external boundaries · {dataset.datasetSourceLabel}</p>
          <p className="tabular-nums">
            {layerMode === 'state'
              ? `${dataset.totalStates} States & UTs`
              : `${dataset.totalStates} States & UTs · ${dataset.totalDistricts} Districts`}
          </p>
        </div>
        </div>

        {/* The map is the page: panels float on its sea */}
        <section aria-label="Map" className="relative md:absolute md:inset-0">
          <div className="relative aspect-[580/640] md:aspect-auto md:h-full overflow-hidden">
          <ZoomableMapCanvas
            regions={projectedStates}
            viewBoxWidth={INDIA_VB_W}
            viewBoxHeight={INDIA_VB_H}
            mode="national"
            showNames={showNames}
            selectedId={layerMode === 'state' ? recentStateId : null}
            selectedBorderColor={theme.selectedBorder}
            notedIds={layerMode === 'district' ? notedStateIds : undefined}
            insetLeft={wide ? PANEL_W : 0}
            getRegionStyle={getRegionStyle}
            onRegionTap={handleRegionTap}
            onBackgroundTap={() => setRecentStateId(null)}
            ariaLabel="Interactive official map of India showing states and union territories"
          />

          {/* Non-blocking tactile toast for state toggle or instant reset Undo */}
          {toast && (
            <div
              role="status"
              aria-live="polite"
              className={`absolute left-1/2 md:left-[calc(50%+190px)] -translate-x-1/2 bottom-20 z-20 px-4 py-2 rounded-full bg-[#111915]/92 backdrop-blur-sm text-white text-xs font-semibold flex items-center gap-2.5 shadow-lg whitespace-nowrap ${
                toast.kind === 'toggle' ? 'pointer-events-none' : ''
              }`}
            >
              {toast.kind === 'toggle' ? (
                <>
                  {toast.visited && (
                    <Check className="w-3.5 h-3.5" style={{ color: theme.shareVisited }} />
                  )}
                  <span>
                    {toast.name} · {toast.visited ? 'Visited' : 'Unmarked'}
                  </span>
                </>
              ) : (
                <>
                  <span>Map cleared</span>
                  <button
                    type="button"
                    onClick={() => {
                      onRestoreVisited(toast.prevStates, toast.prevDistricts);
                      setToast(null);
                    }}
                    className="underline underline-offset-2 font-bold text-[#FCD8A8] hover:text-white cursor-pointer"
                  >
                    Undo
                  </button>
                </>
              )}
            </div>
          )}
          </div>
          <div className="mx-4 mb-6 md:m-0 md:absolute md:z-10 md:bottom-4 md:left-[396px] px-2 md:pr-4 py-1 rounded-2xl bg-white shadow-[0_6px_20px_rgba(11,63,92,0.18)] flex items-center justify-between gap-2 md:gap-3">
            <button
              type="button"
              role="switch"
              aria-checked={showNames}
              onClick={onToggleShowNames}
              className="inline-flex items-center gap-2 h-9 px-2.5 rounded-lg text-xs font-medium text-[#46524B] hover:text-[#111915] hover:bg-[#ECEFEA] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <span>Names</span>
              <span
                className="relative inline-flex h-4 w-7 items-center rounded-full transition-colors"
                style={{ backgroundColor: showNames ? theme.primary : '#CBD2CB' }}
              >
                <span
                  className={`inline-block h-3 w-3 rounded-full bg-white shadow-2xs transition-transform ${
                    showNames ? 'translate-x-3.5' : 'translate-x-0.5'
                  }`}
                />
              </span>
            </button>

            <button
              type="button"
              onClick={handleInstantReset}
              disabled={visitedStatesCount === 0 && visitedDistrictsCount === 0}
              className="inline-flex items-center gap-1.5 h-9 px-2.5 rounded-lg text-xs font-medium text-[#55605A] hover:text-[#B91C1C] hover:bg-[#FEECEC] disabled:opacity-35 disabled:hover:bg-transparent disabled:hover:text-[#55605A] disabled:cursor-not-allowed transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              title="Reset whole map"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Reset</span>
            </button>

            {layerMode === 'state' ? (
              <div className="flex items-center gap-3 text-xs text-[#55605A]" aria-label="Map legend">
                <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
                  <span
                    className="w-3 h-3 rounded-[4px] inline-block"
                    style={{ backgroundColor: theme.primary }}
                  />
                  Visited
                </span>
                <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
                  <span
                    className="w-3 h-3 rounded-[4px] inline-block border border-[#D4DBD3]"
                    style={{ backgroundColor: MAP_COLORS.unvisitedFill }}
                  />
                  Not yet
                </span>
              </div>
            ) : (
              <div
                className="flex items-center gap-2 text-xs text-[#55605A]"
                aria-label="District coverage intensity legend"
              >
                <span className="whitespace-nowrap">0%</span>
                <div className="flex items-center gap-0.5">
                  {theme.choropleth.map((stop) => (
                    <span
                      key={stop.label}
                      title={stop.label}
                      className="w-3.5 h-3 first:rounded-l-[3px] last:rounded-r-[3px] inline-block"
                      style={{ backgroundColor: stop.fill }}
                    />
                  ))}
                </div>
                <span className="whitespace-nowrap">100%</span>
              </div>
            )}
          </div>
        </section>
      </main>
    </div>
  );
};
