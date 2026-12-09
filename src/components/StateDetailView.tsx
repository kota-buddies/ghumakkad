import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, Check, MapPin, RotateCcw } from 'lucide-react';
import type { IndiaMapDataset, MapColorKey, ProjectedRegion, StateFeature } from '../types/map';
import { MAP_COLORS, getMapTheme } from '../utils/colors';
import { projectFeaturesToSvg } from '../utils/indiaMapData';
import { PlaceChecklist, type ChecklistItem } from './PlaceChecklist';
import { ProgressCard } from './ProgressCard';
import { ZoomableMapCanvas, type RegionStyleInfo } from './ZoomableMapCanvas';

const STATE_VB_W = 580;
const STATE_VB_H = 520;

interface StateDetailViewProps {
  dataset: IndiaMapDataset;
  stateFeature: StateFeature;
  isStateVisited: boolean;
  visitedDistricts: Record<string, boolean>;
  districtNotes: Record<string, string>;
  mapColor: MapColorKey;
  showNames: boolean;
  onBack: () => void;
  onToggleStateVisited: (stateId: string) => void;
  onToggleDistrictVisited: (districtId: string, stateId: string) => void;
  onSaveDistrictNote: (districtId: string, note: string) => void;
  onToggleShowNames: () => void;
  onResetStateDistricts: (districtIds: string[]) => void;
  onRestoreDistricts: (prevDistricts: Record<string, boolean>) => void;
}

export const StateDetailView: React.FC<StateDetailViewProps> = ({
  dataset,
  stateFeature,
  isStateVisited,
  visitedDistricts,
  districtNotes,
  mapColor,
  showNames,
  onBack,
  onToggleStateVisited,
  onToggleDistrictVisited,
  onSaveDistrictNote,
  onToggleShowNames,
  onResetStateDistricts,
  onRestoreDistricts,
}) => {
  const stateId = stateFeature.properties.id;
  const stateName = stateFeature.properties.name;
  const regionLabel = stateFeature.properties.isUT ? 'UT' : 'State';

  const theme = useMemo(() => getMapTheme(mapColor), [mapColor]);

  const districts = useMemo(
    () => dataset.districtsByStateId[stateId] ?? [],
    [dataset.districtsByStateId, stateId]
  );

  const projectedDistricts = useMemo(
    () => projectFeaturesToSvg(districts, STATE_VB_W, STATE_VB_H, 24),
    [districts]
  );

  const [activeDistrictId, setActiveDistrictId] = useState<string>(
    () => districts[0]?.properties.id ?? ''
  );
  const [toast, setToast] = useState<
    | { kind: 'toggle'; name: string; visited: boolean }
    | { kind: 'reset'; prevDistricts: Record<string, boolean> }
    | null
  >(null);
  const toastTimerRef = useRef<number | null>(null);

  useEffect(() => {
    setActiveDistrictId(districts[0]?.properties.id ?? '');
  }, [stateId, districts]);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    };
  }, []);

  const activeDistrict = useMemo(
    () => districts.find((d) => d.properties.id === activeDistrictId) ?? districts[0] ?? null,
    [districts, activeDistrictId]
  );

  // Auto-save active district memory note
  const savedDistrictNote = activeDistrict
    ? districtNotes[activeDistrict.properties.id] ?? ''
    : '';
  const [draftDistrictNote, setDraftDistrictNote] = useState(savedDistrictNote);
  const [districtSaveLabel, setDistrictSaveLabel] = useState<'idle' | 'saving' | 'saved'>('idle');
  const districtSaveTimerRef = useRef<number | null>(null);

  useEffect(() => {
    setDraftDistrictNote(savedDistrictNote);
    setDistrictSaveLabel('idle');
  }, [activeDistrict?.properties.id, savedDistrictNote]);

  useEffect(() => {
    return () => {
      if (districtSaveTimerRef.current) window.clearTimeout(districtSaveTimerRef.current);
    };
  }, []);

  const handleDistrictNoteChange = (value: string) => {
    if (!activeDistrict) return;
    const dtId = activeDistrict.properties.id;
    setDraftDistrictNote(value);
    setDistrictSaveLabel('saving');
    if (districtSaveTimerRef.current) window.clearTimeout(districtSaveTimerRef.current);
    districtSaveTimerRef.current = window.setTimeout(() => {
      onSaveDistrictNote(dtId, value);
      setDistrictSaveLabel('saved');
    }, 400);
  };

  const handleDistrictNoteBlur = () => {
    if (!activeDistrict) return;
    if (districtSaveTimerRef.current) window.clearTimeout(districtSaveTimerRef.current);
    if (draftDistrictNote !== savedDistrictNote) {
      onSaveDistrictNote(activeDistrict.properties.id, draftDistrictNote);
      setDistrictSaveLabel('saved');
    }
  };

  const visitedCount = useMemo(
    () => districts.filter((d) => Boolean(visitedDistricts[d.properties.id])).length,
    [districts, visitedDistricts]
  );
  const totalCount = districts.length;
  const coveragePct = totalCount > 0 ? Math.round((visitedCount / totalCount) * 100) : 0;

  const notedDistrictIds = useMemo(() => {
    const map: Record<string, boolean> = {};
    for (const d of districts) {
      if (districtNotes[d.properties.id]?.trim()) {
        map[d.properties.id] = true;
      }
    }
    return map;
  }, [districts, districtNotes]);

  const savedDistrictMemories = useMemo(
    () =>
      districts
        .filter((d) => Boolean(districtNotes[d.properties.id]?.trim()))
        .map((d) => ({
          id: d.properties.id,
          name: d.properties.name,
          note: districtNotes[d.properties.id].trim(),
          visited: Boolean(visitedDistricts[d.properties.id]),
        })),
    [districts, districtNotes, visitedDistricts]
  );

  const getRegionStyle = useCallback(
    (region: ProjectedRegion): RegionStyleInfo => {
      const isVisited = Boolean(visitedDistricts[region.id]);
      return {
        fill: isVisited ? theme.primary : MAP_COLORS.unvisitedFill,
        isDark: isVisited,
      };
    },
    [visitedDistricts, theme.primary]
  );

  const handleDistrictTap = useCallback(
    (region: ProjectedRegion) => {
      const willColor = !visitedDistricts[region.id];
      setActiveDistrictId(region.id);
      onToggleDistrictVisited(region.id, stateId);
      setToast({ kind: 'toggle', name: region.name, visited: willColor });

      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
      toastTimerRef.current = window.setTimeout(() => {
        setToast(null);
      }, 1600);
    },
    [visitedDistricts, onToggleDistrictVisited, stateId]
  );

  const districtChecklistItems = useMemo<ChecklistItem[]>(
    () =>
      districts.map((d) => ({
        id: d.properties.id,
        name: d.properties.name,
        visited: Boolean(visitedDistricts[d.properties.id]),
      })),
    [districts, visitedDistricts]
  );

  const handleChecklistDistrictToggle = useCallback(
    (districtId: string) => {
      const region = projectedDistricts.find((r) => r.id === districtId);
      if (region) handleDistrictTap(region);
    },
    [projectedDistricts, handleDistrictTap]
  );

  const handleInstantReset = useCallback(() => {
    const prevDistricts = { ...visitedDistricts };
    onResetStateDistricts(districts.map((d) => d.properties.id));
    setToast({ kind: 'reset', prevDistricts });

    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => {
      setToast(null);
    }, 3500);
  }, [visitedDistricts, districts, onResetStateDistricts]);

  const effectiveStateVisited = isStateVisited || visitedCount > 0;

  return (
    <div className="min-h-screen flex flex-col bg-[#F6F7F5] text-[#111915]">
      {/* Sticky State Detail Header */}
      <header className="sticky top-0 z-30 bg-[#F6F7F5]/94 backdrop-blur-md border-b border-[#E2E6E1]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-15 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 min-w-0">
            <button
              type="button"
              onClick={onBack}
              aria-label="Back to India map"
              className="w-11 h-11 -ml-2 rounded-xl flex items-center justify-center text-[#111915] hover:bg-[#E9EDE8] active:scale-95 transition-all cursor-pointer shrink-0"
            >
              <ArrowLeft className="w-5 h-5" />
            </button>
            <div className="min-w-0">
              <h1 className="font-display text-lg sm:text-2xl font-extrabold tracking-tight text-[#111915] truncate">
                {stateName}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => onToggleStateVisited(stateId)}
              className={`h-10 px-3.5 rounded-xl text-xs font-semibold transition-colors inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer ${
                effectiveStateVisited
                  ? 'text-white hover:opacity-95'
                  : 'bg-white border border-[#D6DDD5] text-[#111915] hover:bg-[#EFF3EE]'
              }`}
              style={effectiveStateVisited ? { backgroundColor: theme.primary } : undefined}
            >
              {effectiveStateVisited && <Check className="w-3.5 h-3.5" />}
              {effectiveStateVisited ? `${regionLabel} visited` : `Mark ${regionLabel.toLowerCase()}`}
            </button>

            <button
              type="button"
              role="switch"
              aria-checked={showNames}
              onClick={onToggleShowNames}
              aria-label={showNames ? 'Hide district names' : 'Show district names'}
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
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-4 flex flex-col gap-4">
        <ProgressCard
          primaryLabel={`${visitedCount} of ${totalCount} ${totalCount === 1 ? 'district' : 'districts'}`}
          secondaryLabel={`${regionLabel}: ${effectiveStateVisited ? 'Visited ✓' : 'Not visited'}`}
          percentage={coveragePct}
          accentColor={theme.primary}
          ariaLabel={`${stateName} district progress`}
          panelToggleLabel={`Show ${stateName} districts list`}
          panel={
            <PlaceChecklist
              items={districtChecklistItems}
              theme={theme}
              onToggle={handleChecklistDistrictToggle}
              emptyVisitedText="No districts marked yet. Tap one on the map or here."
              allDoneText={`You've covered every district in ${stateName}!`}
            />
          }
        />

        <div className="flex flex-col lg:grid lg:grid-cols-12 gap-5">
          {/* Left: Primary Interactive District SVG Map */}
          <section className="lg:col-span-7 flex flex-col">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-2.5">
              <p className="text-xs text-[#55605A]">
                Tap any district to color or uncolor it. Pinch or scroll to zoom in.
              </p>
              <div className="flex items-center gap-3 text-xs text-[#55605A] shrink-0">
                <button
                  type="button"
                  onClick={handleInstantReset}
                  disabled={visitedCount === 0}
                  className="inline-flex items-center gap-1 h-8 px-2 rounded-lg text-xs font-medium text-[#55605A] hover:text-[#B91C1C] hover:bg-[#FEECEC] disabled:opacity-35 disabled:hover:bg-transparent disabled:hover:text-[#55605A] disabled:cursor-not-allowed transition-colors whitespace-nowrap cursor-pointer"
                  title={`Reset districts in ${stateName}`}
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Reset</span>
                </button>
                <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
                  <span
                    className="w-2.5 h-2.5 rounded-[3px] inline-block"
                    style={{ backgroundColor: theme.primary }}
                  />
                  Visited
                </span>
                <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
                  <span
                    className="w-2.5 h-2.5 rounded-[3px] inline-block border border-[#D4DBD3]"
                    style={{ backgroundColor: MAP_COLORS.unvisitedFill }}
                  />
                  Not yet
                </span>
              </div>
            </div>

            <div className="relative h-[410px] sm:h-[520px] lg:h-[600px] bg-white rounded-3xl border border-[#E2E6E1] overflow-hidden shadow-2xs">
              <ZoomableMapCanvas
                regions={projectedDistricts}
                viewBoxWidth={STATE_VB_W}
                viewBoxHeight={STATE_VB_H}
                mode="state-detail"
                showNames={showNames}
                selectedId={activeDistrict?.properties.id ?? null}
                selectedBorderColor={theme.selectedBorder}
                notedIds={notedDistrictIds}
                getRegionStyle={getRegionStyle}
                onRegionTap={handleDistrictTap}
                ariaLabel={`Interactive district map of ${stateName}`}
              />

              {toast && (
                <div
                  role="status"
                  aria-live="polite"
                  className={`absolute left-1/2 -translate-x-1/2 bottom-4 z-20 px-4 py-2 rounded-full bg-[#111915]/92 backdrop-blur-sm text-white text-xs font-semibold flex items-center gap-2.5 shadow-lg whitespace-nowrap ${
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
                      <span>{stateName} cleared</span>
                      <button
                        type="button"
                        onClick={() => {
                          onRestoreDistricts(toast.prevDistricts);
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
          </section>

          {/* Right / Below: Single Clean Memory Card (defaults to selected district) */}
          <section className="lg:col-span-5 flex flex-col">
            <div className="bg-white rounded-2xl border border-[#E2E6E1] p-4 sm:p-5">
              <div className="flex items-center justify-between gap-2 mb-3">
                <div className="flex items-center gap-2 min-w-0">
                  <MapPin className="w-4 h-4 shrink-0" style={{ color: theme.primary }} />
                  <h2 className="font-display text-base font-bold text-[#111915] truncate">
                    Memory
                  </h2>
                </div>
                <span className="text-xs text-[#6B766F] shrink-0">
                  {districtSaveLabel === 'saving'
                    ? 'Saving…'
                    : districtSaveLabel === 'saved'
                    ? 'Saved'
                    : 'Auto-saves'}
                </span>
              </div>

              {districts.length > 0 && (
                <div className="mb-3 flex items-center gap-2">
                  <label htmlFor="district-memory-select" className="sr-only">
                    Choose district for memory
                  </label>
                  <select
                    id="district-memory-select"
                    value={activeDistrict?.properties.id ?? ''}
                    onChange={(e) => setActiveDistrictId(e.target.value)}
                    className="flex-1 h-10 px-3 rounded-xl bg-[#F6F7F5] border border-[#DCE2DB] focus:border-[#111915] focus:bg-white text-sm font-medium text-[#111915] focus:outline-none transition-colors cursor-pointer"
                  >
                    {districts.map((dt) => {
                      const isVis = Boolean(visitedDistricts[dt.properties.id]);
                      const hasNote = Boolean(districtNotes[dt.properties.id]?.trim());
                      return (
                        <option key={dt.properties.id} value={dt.properties.id}>
                          {dt.properties.name}
                          {isVis ? ' ✓' : ''}
                          {hasNote ? ' (note)' : ''}
                        </option>
                      );
                    })}
                  </select>

                  {activeDistrict && (
                    <button
                      type="button"
                      onClick={() =>
                        onToggleDistrictVisited(activeDistrict.properties.id, stateId)
                      }
                      className={`h-10 px-3.5 rounded-xl text-xs font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                        visitedDistricts[activeDistrict.properties.id]
                          ? 'text-white hover:opacity-95'
                          : 'bg-[#EEF2ED] text-[#28332C] hover:bg-[#E2E9E1]'
                      }`}
                      style={
                        visitedDistricts[activeDistrict.properties.id]
                          ? { backgroundColor: theme.primary }
                          : undefined
                      }
                    >
                      {visitedDistricts[activeDistrict.properties.id] ? 'Visited ✓' : 'Mark visited'}
                    </button>
                  )}
                </div>
              )}

              <textarea
                id="district-note-input"
                value={draftDistrictNote}
                onChange={(e) => handleDistrictNoteChange(e.target.value)}
                onBlur={handleDistrictNoteBlur}
                rows={4}
                maxLength={500}
                placeholder={
                  activeDistrict
                    ? `Write a memory for ${activeDistrict.properties.name}… (e.g. favourite cafe, sunset spot, road trip)`
                    : 'Tap a district on the map to write a memory…'
                }
                className="w-full rounded-xl bg-[#FAFBF9] border border-[#DCE2DB] focus:border-[#111915] focus:bg-white p-3 text-sm text-[#111915] placeholder:text-[#86918A] focus:outline-none transition-colors resize-y leading-relaxed"
              />

              {savedDistrictMemories.length > 0 && (
                <div className="mt-4 pt-3.5 border-t border-[#ECEFEA]">
                  <p className="text-xs font-semibold text-[#55605A] mb-2">
                    Saved memories ({savedDistrictMemories.length})
                  </p>
                  <div className="space-y-2 max-h-[260px] overflow-y-auto subtle-scroll pr-1">
                    {savedDistrictMemories.map((item) => {
                      const isCurrent = item.id === activeDistrict?.properties.id;
                      return (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => setActiveDistrictId(item.id)}
                          className="w-full text-left p-3 rounded-xl border transition-colors cursor-pointer"
                          style={
                            isCurrent
                              ? { backgroundColor: theme.softBg, borderColor: theme.softBorder }
                              : { backgroundColor: '#FAFBF9', borderColor: '#E7EBE6' }
                          }
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-bold text-[#111915] truncate">
                              {item.name}
                            </span>
                            <span className="text-[11px] text-[#5F6C64] shrink-0">
                              {item.visited ? 'Visited ✓' : 'Saved'}
                            </span>
                          </div>
                          <p className="text-xs text-[#4C5851] mt-1 line-clamp-2 leading-relaxed">
                            {item.note}
                          </p>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          </section>
        </div>
      </main>

      {/* Footer dataset year note */}
      <footer className="max-w-7xl w-full mx-auto px-4 sm:px-6 py-4 border-t border-[#E7EBE6]">
        <p className="text-[11px] text-[#6B766F]">
          Official India external boundaries · {dataset.datasetSourceLabel}
        </p>
      </footer>
    </div>
  );
};
