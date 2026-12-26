import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Check, Image as ImageIcon, X } from 'lucide-react';
import type { IndiaMapDataset, MapLayerMode, UserProfile } from '../types/map';
import { MAP_COLORS, getDistrictCoverageStyle, getMapTheme } from '../utils/colors';
import {
  CARD_H, CARD_MAP_H, CARD_MAP_PADDING, CARD_MAP_W, CARD_W, drawShareCard,
} from '../utils/exportShareCard';
import { projectFeaturesToSvg } from '../utils/indiaMapData';
import { onWiped } from '../utils/redraw';
import { saveFile, saveMessage } from '../utils/saveFile';
import { OpenInChrome } from './OpenInChrome';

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
  const [showNames, setShowNames] = useState(true);
  const [feedback, setFeedback] = useState<string | null>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [redraws, setRedraws] = useState(0);
  useEffect(() => (canvasRef.current ? onWiped(canvasRef.current, () => setRedraws((n) => n + 1)) : undefined), []);
  const theme = useMemo(() => getMapTheme(profile.mapColor), [profile.mapColor]);

  const regions = useMemo(
    () => projectFeaturesToSvg(dataset.states, CARD_MAP_W, CARD_MAP_H, CARD_MAP_PADDING),
    [dataset.states]
  );

  useEffect(() => {
    const byState = layerMode === 'state';
    const districtsIn = (stateId: string) =>
      (dataset.districtsByStateId[stateId] ?? []).filter((d) => visitedDistricts[d.properties.id]).length;
    const states = dataset.states.filter((s) =>
      byState ? visitedStates[s.properties.id] : districtsIn(s.properties.id)
    ).length;
    const districts = dataset.districts.filter((d) => visitedDistricts[d.properties.id]).length;
    const [visited, total] = byState ? [states, dataset.totalStates] : [districts, dataset.totalDistricts];
    const edge = theme.choropleth[5].fill;
    let active = true;
    document.fonts.ready.then(() => {
      const c = canvasRef.current?.getContext('2d');
      if (!active || !c) return;
      drawShareCard(c, {
        regions,
        styleOf: (id) => {
          if (byState) {
            return visitedStates[id]
              ? { fill: theme.primary, isDark: true, raised: edge }
              : { fill: MAP_COLORS.unvisitedFill, isDark: false };
          }
          const count = districtsIn(id);
          return {
            ...getDistrictCoverageStyle(count, dataset.districtsByStateId[id]?.length ?? 0, profile.mapColor),
            raised: count ? edge : undefined,
          };
        },
        showNames,
        name: profile.name === 'Traveller' ? '' : profile.name.trim(),
        percent: total ? Math.round((visited / total) * 100) : 0,
        caption: byState ? "of India's states & UTs visited" : "of India's districts visited",
        stats: byState
          ? [[visited, 'Visited'], [total - visited, 'Remaining']]
          : [[states, 'States'], [districts, 'Districts']],
        accent: theme.primary,
      });
    });
    return () => {
      active = false;
    };
  }, [dataset, layerMode, visitedStates, visitedDistricts, profile, theme, regions, showNames, redraws]);

  const handleSave = () => {
    canvasRef.current?.toBlob(async (blob) => {
      if (!blob) return setFeedback('Could not make the picture. Please try again.');
      const file = new File([blob], `safarstory-india-${layerMode}-map.png`, { type: 'image/png' });
      setFeedback(saveMessage(await saveFile(file), 'picture'));
    }, 'image/png');
  };

  return (
    <div
      className="fixed inset-0 z-50 flex flex-col map-page text-[#111915] overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-label="Share your map"
    >
      <OpenInChrome />
      <div className="w-full max-w-4xl mx-auto px-4 sm:px-6 py-4 flex items-center justify-between gap-4 shrink-0">
        <h2 className="font-display text-lg font-bold">Share your map</h2>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close share window"
          className="w-11 h-11 rounded-xl bg-white border border-[#E9DFC6] hover:bg-[#FBF1DA] flex items-center justify-center transition-colors cursor-pointer"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      <div className="flex-1 w-full max-w-4xl mx-auto px-4 sm:px-6 pb-8 flex flex-col md:flex-row items-center justify-center gap-6 md:gap-10">
        <canvas
          ref={canvasRef}
          width={CARD_W}
          height={CARD_H}
          role="img"
          aria-label="Picture of your India map"
          className="block h-auto rounded-[22px] shadow-[0_10px_36px_rgba(60,40,10,0.18)] shrink-0"
          style={{ width: `min(100%, 380px, max(200px, calc((100svh - 250px) * ${CARD_W / CARD_H})))` }}
        />

        <div className="w-full max-w-[360px] flex flex-col gap-3">
          <label className="flex items-center justify-between px-1 min-h-10 text-sm font-medium cursor-pointer">
            State names
            <input
              type="checkbox"
              checked={showNames}
              onChange={(e) => setShowNames(e.target.checked)}
              className="w-5 h-5"
              style={{ accentColor: theme.primary }}
            />
          </label>
          <button
            type="button"
            onClick={handleSave}
            className="w-full h-12 rounded-xl text-white font-semibold text-sm flex items-center justify-center gap-2 transition-all hover:opacity-95 active:scale-[0.99] cursor-pointer"
            style={{ backgroundColor: theme.primary }}
          >
            <ImageIcon className="w-4 h-4" />
            Save picture
          </button>
          {feedback && (
            <p role="status" className="text-sm font-medium flex items-center justify-center gap-1.5 text-center">
              <Check className="w-3.5 h-3.5 shrink-0" />
              {feedback}
            </p>
          )}
        </div>
      </div>
    </div>
  );
};
