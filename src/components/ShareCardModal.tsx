import React, { useMemo, useState } from 'react';
import { Check, Download, Instagram, X } from 'lucide-react';
import type { IndiaMapDataset, MapLayerMode, UserProfile } from '../types/map';
import { getMapTheme, getShareCardFill } from '../utils/colors';
import { renderShareCardToBlob } from '../utils/exportShareCard';
import { computeVisibleLabels, projectFeaturesToSvg } from '../utils/indiaMapData';

const CARD_MAP_W = 480;
const CARD_MAP_H = 540;

interface ShareCardModalProps {
  dataset: IndiaMapDataset;
  layerMode: MapLayerMode;
  visitedStates: Record<string, boolean>;
  visitedDistricts: Record<string, boolean>;
  profile: UserProfile;
  onClose: () => void;
}

export const ShareCardModal: React.FC<ShareCardModalProps> = ({
  dataset,
  layerMode,
  visitedStates,
  visitedDistricts,
  profile,
  onClose,
}) => {
  const [showCardNames, setShowCardNames] = useState(true);
  const [busyAction, setBusyAction] = useState<'save' | 'share' | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const theme = useMemo(() => getMapTheme(profile.mapColor), [profile.mapColor]);

  const projectedStates = useMemo(
    () => projectFeaturesToSvg(dataset.states, CARD_MAP_W, CARD_MAP_H, 12),
    [dataset.states]
  );

  const visitedStatesCount = useMemo(
    () => dataset.states.filter((s) => Boolean(visitedStates[s.properties.id])).length,
    [dataset.states, visitedStates]
  );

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

  const statePercent =
    dataset.totalStates > 0
      ? Math.round((visitedStatesCount / dataset.totalStates) * 100)
      : 0;
  const districtPercent =
    dataset.totalDistricts > 0
      ? Math.round((visitedDistrictsCount / dataset.totalDistricts) * 100)
      : 0;

  const heroPercent = layerMode === 'state' ? statePercent : districtPercent;

  const visibleLabels = useMemo(() => {
    if (!showCardNames) return [];
    return computeVisibleLabels(projectedStates, { zoom: 1, mode: 'share-card' });
  }, [showCardNames, projectedStates]);

  const styleById = useMemo(() => {
    const map = new Map<string, { fill: string; isDark: boolean }>();
    for (const r of projectedStates) {
      const counts = districtCountsByState[r.id] ?? { visited: 0, total: 0 };
      map.set(
        r.id,
        getShareCardFill(
          layerMode,
          Boolean(visitedStates[r.id]),
          counts.visited,
          counts.total,
          profile.mapColor
        )
      );
    }
    return map;
  }, [projectedStates, layerMode, visitedStates, districtCountsByState, profile.mapColor]);

  const triggerDownload = (blob: Blob) => {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `ghumakkad-india-${layerMode}-map.png`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1500);
  };

  const generateBlob = () =>
    renderShareCardToBlob({
      projectedStates,
      viewBoxWidth: CARD_MAP_W,
      viewBoxHeight: CARD_MAP_H,
      layerMode,
      mapColor: profile.mapColor,
      showNames: showCardNames,
      visitedStates,
      districtCountsByState,
      visitedStatesCount,
      statesCoveredByDistrictsCount,
      totalStates: dataset.totalStates,
      visitedDistrictsCount,
      totalDistricts: dataset.totalDistricts,
      profile,
      datasetYearLabel: dataset.datasetYearLabel,
    });

  const handleSaveImage = async () => {
    try {
      setBusyAction('save');
      setFeedback(null);
      const blob = await generateBlob();
      triggerDownload(blob);
      setFeedback('Saved 9:16 PNG image.');
    } catch {
      setFeedback('Could not generate image. Please try again.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleShareInstagram = async () => {
    try {
      setBusyAction('share');
      setFeedback(null);
      const blob = await generateBlob();
      const file = new File([blob], `ghumakkad-india-${layerMode}-map.png`, {
        type: 'image/png',
      });

      const nav = navigator as Navigator & {
        canShare?: (data: ShareData) => boolean;
      };

      if (nav.share && nav.canShare?.({ files: [file] })) {
        await nav.share({
          files: [file],
          title: 'My Ghumakkad India Map',
          text: `${heroPercent}% of India visited on ghumakkad.app`,
        });
        setFeedback('Shared your story card.');
      } else {
        triggerDownload(blob);
        setFeedback('Saved 9:16 story PNG — open Instagram Stories to post.');
      }
    } catch (err) {
      if ((err as Error)?.name !== 'AbortError') {
        setFeedback('Could not share directly — try Save image.');
      }
    } finally {
      setBusyAction(null);
    }
  };

  const cleanName = profile.name.trim() || 'Traveller';
  const currentYear = new Date().getFullYear();

  const statCols =
    layerMode === 'state'
      ? [
          { value: String(visitedStatesCount), label: 'Visited' },
          {
            value: String(Math.max(0, dataset.totalStates - visitedStatesCount)),
            label: 'Remaining',
          },
        ]
      : [
          { value: String(statesCoveredByDistrictsCount), label: 'States' },
          { value: String(visitedDistrictsCount), label: 'Districts' },
        ];

  return (
    <div
      className="fixed inset-0 z-50 flex flex-col bg-[#140C18]/92 backdrop-blur-md overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-label="Share your India map card"
    >
      {/* Top Modal Bar */}
      <div className="w-full max-w-4xl mx-auto px-4 sm:px-6 py-4 flex items-center justify-between gap-4 shrink-0">
        <div>
          <h2 className="font-display text-lg font-bold text-white">Share your map</h2>
          <p className="text-xs text-white/65">
            9:16 Story card · {layerMode === 'state' ? 'State map' : 'District map'}
          </p>
        </div>

        <button
          type="button"
          onClick={onClose}
          aria-label="Close share card"
          className="w-11 h-11 rounded-xl bg-white/10 hover:bg-white/18 text-white flex items-center justify-center transition-colors cursor-pointer"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      {/* Main Preview + Controls */}
      <div className="flex-1 w-full max-w-4xl mx-auto px-4 sm:px-6 pb-8 flex flex-col md:flex-row items-center justify-center gap-6 md:gap-10">
        {/* Viral 9:16 Plum-to-Terracotta Sunset Story Card */}
        <div
          className="relative w-full max-w-[330px] sm:max-w-[360px] aspect-[9/16] rounded-[26px] overflow-hidden shadow-2xl shadow-black/55 flex flex-col justify-between px-6 py-6 shrink-0 border border-white/12"
          style={{
            background:
              'linear-gradient(170deg, #2A1235 0%, #411A34 38%, #6E2B2F 72%, #99432B 100%)',
          }}
        >
          <div
            className="pointer-events-none absolute inset-0"
            style={{
              background:
                'radial-gradient(circle at 50% 42%, rgba(242, 128, 56, 0.12) 0%, rgba(242, 128, 56, 0) 68%)',
            }}
          />

          {/* Top-Left Brand Header */}
          <div className="relative z-10 text-left">
            <p className="font-display text-2xl sm:text-[26px] font-extrabold tracking-tight text-white leading-none">
              Ghumakkad
            </p>
            <p className="text-xs sm:text-[13px] font-medium text-[#E8E0F0]/75 mt-1.5">
              My India · {currentYear}
            </p>
          </div>

          {/* Centered India Map */}
          <div className="relative z-10 flex-1 flex items-center justify-center my-1 min-h-0">
            <svg
              viewBox={`0 0 ${CARD_MAP_W} ${CARD_MAP_H}`}
              preserveAspectRatio="xMidYMid meet"
              className="map-svg w-full h-full max-h-[295px]"
              aria-label="Share card mini map of India"
            >
              {projectedStates.map((r) => {
                const style = styleById.get(r.id) ?? {
                  fill: '#423B52',
                  isDark: true,
                };
                return (
                  <path
                    key={r.id}
                    d={r.pathD}
                    fill={style.fill}
                    stroke="rgba(255,255,255,0.22)"
                    strokeWidth={0.9}
                    strokeLinejoin="round"
                    strokeLinecap="round"
                  />
                );
              })}

              {showCardNames &&
                visibleLabels.map((lbl) => {
                  const style = styleById.get(lbl.id);
                  const textFill = style?.isDark ? 'rgba(255,255,255,0.92)' : '#1E1418';
                  const lineHeight = lbl.fontSize * 1.16;
                  const startY = lbl.y - ((lbl.lines.length - 1) * lineHeight) / 2;
                  return (
                    <text
                      key={lbl.id}
                      x={lbl.x}
                      y={startY}
                      textAnchor="middle"
                      dominantBaseline="central"
                      fill={textFill}
                      fontSize={lbl.fontSize}
                      fontWeight={lbl.isCode ? 700 : 600}
                      style={{ fontFamily: '"Plus Jakarta Sans", system-ui, sans-serif' }}
                    >
                      {lbl.lines.map((line, idx) => (
                        <tspan key={idx} x={lbl.x} dy={idx === 0 ? 0 : lineHeight}>
                          {line}
                        </tspan>
                      ))}
                    </text>
                  );
                })}
            </svg>
          </div>

          {/* Hero Percentage + Divider + Synchronous 3-Col Stats + Footer */}
          <div className="relative z-10">
            <div className="text-center">
              <p className="font-display text-[56px] sm:text-[62px] font-extrabold leading-none tracking-tight text-[#FCD8A8] tabular-nums">
                {heroPercent}%
              </p>
              <p className="text-sm font-medium text-[#FFF4E8]/90 mt-1.5">
                {layerMode === 'state'
                  ? "of India's states & UTs visited"
                  : "of India's districts visited"}
              </p>
            </div>

            <div className="my-4 h-px w-full bg-white/20" />

            <div className="grid grid-cols-2 text-center">
              {statCols.map((col, idx) => (
                <div key={`${col.label}-${idx}`}>
                  <p className="font-display text-2xl font-extrabold text-white tabular-nums leading-tight">
                    {col.value}
                  </p>
                  <p className="text-[11px] font-medium text-[#FFEBD9]/75 mt-0.5">{col.label}</p>
                </div>
              ))}
            </div>

            <p className="mt-5 text-center text-xs font-medium text-[#FFE8DA]/78 truncate">
              {cleanName} · ghumakkad.app
            </p>
          </div>
        </div>

        {/* Right / Bottom Export Actions */}
        <div className="w-full max-w-[360px] flex flex-col gap-3">
          <div className="flex items-center justify-between px-1">
            <span className="text-xs font-medium text-white/75">Map names</span>
            <button
              type="button"
              role="switch"
              aria-checked={showCardNames}
              onClick={() => setShowCardNames((prev) => !prev)}
              aria-label={showCardNames ? 'Hide map names on share card' : 'Show map names on share card'}
              className="inline-flex items-center gap-2 h-8 px-1.5 rounded-lg text-xs font-medium text-white/85 hover:text-white transition-colors cursor-pointer"
            >
              <span>{showCardNames ? 'On' : 'Off'}</span>
              <span
                className="relative inline-flex h-4 w-7 items-center rounded-full transition-colors"
                style={{ backgroundColor: showCardNames ? theme.primary : 'rgba(255,255,255,0.25)' }}
              >
                <span
                  className={`inline-block h-3 w-3 rounded-full bg-white shadow-2xs transition-transform ${
                    showCardNames ? 'translate-x-3.5' : 'translate-x-0.5'
                  }`}
                />
              </span>
            </button>
          </div>

          <div className="flex flex-col gap-2.5">
            <button
              type="button"
              onClick={handleShareInstagram}
              disabled={busyAction !== null}
              className="w-full h-12 rounded-xl bg-white hover:bg-[#F3F5F2] active:scale-[0.99] text-[#111915] font-semibold text-sm flex items-center justify-center gap-2 transition-all cursor-pointer disabled:opacity-60"
            >
              <Instagram className="w-4 h-4" />
              {busyAction === 'share' ? 'Preparing Story…' : 'Share to Instagram'}
            </button>

            <button
              type="button"
              onClick={handleSaveImage}
              disabled={busyAction !== null}
              className="w-full h-12 rounded-xl text-white font-semibold text-sm flex items-center justify-center gap-2 transition-all hover:opacity-95 active:scale-[0.99] cursor-pointer disabled:opacity-60"
              style={{ backgroundColor: theme.primary }}
            >
              <Download className="w-4 h-4" />
              {busyAction === 'save' ? 'Rendering PNG…' : 'Save image'}
            </button>
          </div>

          {feedback && (
            <p className="text-xs text-[#FCD8A8] flex items-center justify-center gap-1.5 text-center">
              <Check className="w-3.5 h-3.5 shrink-0" />
              <span>{feedback}</span>
            </p>
          )}
        </div>
      </div>
    </div>
  );
};
