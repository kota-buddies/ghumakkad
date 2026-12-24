import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown, Pause, Play, Plus, Undo2 } from 'lucide-react';
import { Reorder } from 'motion/react';
import { useTripRoads } from '../hooks/useTripRoads';
import { useTripStore } from '../hooks/useTripStore';
import type { UserProfile } from '../types/map';
import type { TripSettings, TripShape, TripStop } from '../types/trip';
import { TRIP_SHAPES } from '../types/trip';
import { getMapTheme } from '../utils/colors';
import type { TripMap, TripRoute } from '../utils/tripMap';
import { TRIP_STYLES, buildTripRoute, drawTripFrame, loadTripMap } from '../utils/tripMap';
import { isPlaced, newStop, parseStops, placeToStop, resolveStop } from '../utils/tripPlaces';
import type { AppView } from './AppHeader';
import { AppHeader } from './AppHeader';
import { ShareTripModal } from './ShareTripModal';
import { TripStopRow } from './TripStopRow';

/** Phones get a lighter preview; the saved video is always full size. */
const PREVIEW_SHORT_SIDE = window.matchMedia('(max-width: 640px)').matches ? 600 : 720;

interface TripViewProps {
  profile: UserProfile;
  onChangeView: (view: AppView) => void;
  onOpenProfile: () => void;
}

const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

export const TripView: React.FC<TripViewProps> = ({ profile, onChangeView, onOpenProfile }) => {
  const { trip, setStops, remember, undo, canUndo, updateSettings } = useTripStore();
  const { stops, settings } = trip;
  const roadsVersion = useTripRoads(stops);
  const theme = useMemo(() => getMapTheme(profile.mapColor), [profile.mapColor]);

  const [map, setMap] = useState<TripMap | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [route, setRoute] = useState<TripRoute | null>(null);
  const [playing, setPlaying] = useState(
    () => !window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
  const [isShareOpen, setIsShareOpen] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [focusId, setFocusId] = useState<string | null>(null);

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const seekRef = useRef<HTMLInputElement>(null);
  const clockRef = useRef<HTMLSpanElement>(null);
  const timeRef = useRef(0);

  const loadMap = useCallback(() => {
    setLoadError(false);
    Promise.all([loadTripMap(), document.fonts.ready])
      .then(([loaded]) => setMap(loaded))
      .catch((err) => {
        console.error(err);
        setLoadError(true);
      });
  }, []);
  useEffect(loadMap, [loadMap]);

  // Rebuild shortly after the last change, so dragging and typing stay smooth
  const { shape: videoShape, speed, title } = settings;
  useEffect(() => {
    if (!map) return;
    const timer = window.setTimeout(() => setRoute(buildTripRoute(map, stops, settings)), 120);
    return () => window.clearTimeout(timer);
    // Only these settings change the route itself; the rest are read while drawing
  }, [map, stops, roadsVersion, videoShape, speed, title]);

  const look = useMemo(
    () => ({ settings, routeColor: settings.style === 'night' ? theme.shareVisited : theme.primary }),
    [settings, theme]
  );

  const shape = TRIP_SHAPES[settings.shape];
  const previewScale = PREVIEW_SHORT_SIDE / Math.min(shape.width, shape.height);

  const paint = useCallback(() => {
    const ctx = canvasRef.current?.getContext('2d');
    if (!ctx) return;
    const duration = route?.duration ?? 0;
    if (timeRef.current > duration) timeRef.current = 0;
    drawTripFrame(ctx, route, look, timeRef.current);
    if (seekRef.current) seekRef.current.value = String(duration ? (timeRef.current / duration) * 1000 : 0);
    if (clockRef.current) clockRef.current.textContent = `${clock(timeRef.current)} / ${clock(duration)}`;
  }, [route, look]);

  useEffect(() => {
    paint();
    if (!playing || !route || isShareOpen) return;
    let frame = 0;
    let last = performance.now();
    const tick = (now: number) => {
      timeRef.current = (timeRef.current + Math.min(0.1, (now - last) / 1000)) % route.duration;
      last = now;
      paint();
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [paint, playing, route, isShareOpen, settings.shape]);

  useEffect(() => {
    if (!focusId) return;
    document.getElementById(focusId)?.focus();
    setFocusId(null);
  }, [focusId]);

  // ---- editing the list
  const change = (next: TripStop[]) => {
    remember();
    setStops(next);
  };

  const replaceAt = (index: number, replacement: TripStop[], advance: boolean) => {
    const next = [...stops.slice(0, index), ...replacement, ...stops.slice(index + 1)];
    const following = index + replacement.length;
    if (advance) {
      if (following >= next.length) next.push(newStop());
      setFocusId(`trip-stop-${next[following].id}`);
    }
    change(next);
  };

  const submitText = (index: number, text: string, advance: boolean) => {
    if (!map) return;
    let near = stops.slice(0, index).reverse().find(isPlaced) ?? stops.slice(index + 1).find(isPlaced);
    const parsed = parseStops(map.places, text).map((s, i) => {
      const resolved = resolveStop(map.places, i ? s : { ...s, id: stops[index].id, mode: s.mode || stops[index].mode }, near);
      if (isPlaced(resolved)) near = resolved;
      return resolved;
    });
    if (parsed.length) replaceAt(index, parsed, advance);
  };

  const moveStop = (index: number, delta: -1 | 1) => {
    const to = index + delta;
    if (to < 0 || to >= stops.length) return;
    const next = [...stops];
    [next[index], next[to]] = [next[to], next[index]];
    change(next);
    setFocusId(`trip-node-${stops[index].id}`);
  };

  const addStop = () => {
    const stop = newStop();
    change([...stops, stop]);
    setFocusId(`trip-stop-${stop.id}`);
  };

  const clearAll = () => {
    const fresh = [newStop(), newStop()];
    change(fresh);
    updateSettings({ title: '' });
    setFocusId(`trip-stop-${fresh[0].id}`);
  };

  const canShare = Boolean(route && route.legs.length);

  return (
    <div className="min-h-screen flex flex-col bg-[#F6F7F5] text-[#111915]">
      <AppHeader
        view="trip"
        onChangeView={onChangeView}
        profileName={profile.name}
        onOpenProfile={onOpenProfile}
        onShare={() => setIsShareOpen(true)}
        shareLabel="Share my trip"
        shareDisabled={!canShare}
      />

      <main className="flex-1 max-w-5xl w-full mx-auto px-4 sm:px-6 pt-3.5 pb-8 grid gap-4 md:gap-6 md:grid-cols-[minmax(0,5fr)_minmax(0,6fr)] items-start">
        {/* Preview */}
        <section aria-label="Preview" className="md:sticky md:top-20">
          <div
            className="trip-preview relative mx-auto rounded-3xl border border-[#E2E6E1] overflow-hidden shadow-2xs bg-[#8FD3F4]"
            style={{
              aspectRatio: `${shape.width} / ${shape.height}`,
              ['--ratio' as string]: shape.width / shape.height,
            }}
          >
            <canvas
              ref={canvasRef}
              width={Math.round(shape.width * previewScale)}
              height={Math.round(shape.height * previewScale)}
              role="img"
              aria-label="Animated map of your trip"
              className="block w-full h-full"
            />
            {!map && (
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-white/85 p-6 text-center">
                {loadError ? (
                  <>
                    <p className="text-sm text-[#55605A]">The map didn’t load.</p>
                    <button
                      type="button"
                      onClick={loadMap}
                      className="px-5 h-10 rounded-xl text-white text-sm font-semibold cursor-pointer"
                      style={{ backgroundColor: theme.primary }}
                    >
                      Try again
                    </button>
                  </>
                ) : (
                  <>
                    <div className="w-10 h-10 rounded-full border-2 border-[#DCE2DB] border-t-[#16804D] animate-spin" />
                    <p className="text-xs text-[#55605A]">Loading the world map…</p>
                  </>
                )}
              </div>
            )}
          </div>
          <div className="mt-2.5 flex items-center gap-3">
            <button
              type="button"
              onClick={() => setPlaying((p) => !p)}
              aria-label={playing ? 'Pause' : 'Play'}
              className="w-11 h-11 rounded-full bg-white border border-[#DCE1DB] flex items-center justify-center hover:bg-[#F2F4F1] transition-colors cursor-pointer shrink-0"
            >
              {playing ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4 translate-x-px" />}
            </button>
            <input
              ref={seekRef}
              type="range"
              min={0}
              max={1000}
              defaultValue={0}
              aria-label="Position in the video"
              onChange={(e) => {
                setPlaying(false);
                timeRef.current = (Number(e.target.value) / 1000) * Math.max(0, (route?.duration ?? 0) - 0.01);
                paint();
              }}
              className="trip-range flex-1"
              style={{ color: theme.primary }}
            />
            <span ref={clockRef} className="text-xs text-[#55605A] tabular-nums" />
          </div>
        </section>

        {/* Places and settings */}
        <div className="flex flex-col gap-3 min-w-0">
          <section className="bg-white rounded-2xl border border-[#E5E9E4] shadow-2xs px-4 sm:px-5 py-4">
            <div className="flex items-center justify-between gap-3 min-h-9 mb-1.5">
              <h2 className="font-display text-base sm:text-lg font-extrabold tracking-tight">Places you visited</h2>
              {canUndo && (
                <button
                  type="button"
                  onClick={undo}
                  className="inline-flex items-center gap-1.5 h-9 px-2.5 rounded-lg text-xs font-medium text-[#46524B] hover:bg-[#ECEFEA] transition-colors cursor-pointer"
                >
                  <Undo2 className="w-3.5 h-3.5" />
                  Undo
                </button>
              )}
            </div>

            <Reorder.Group as="ol" axis="y" values={stops} onReorder={setStops} className="flex flex-col">
              {stops.map((stop, i) => (
                <TripStopRow
                  key={stop.id}
                  stop={stop}
                  previous={stops[i - 1]}
                  index={i}
                  isLast={i === stops.length - 1}
                  places={map?.places ?? null}
                  accentColor={theme.primary}
                  onPick={(row, advance) => replaceAt(i, [{ ...stop, ...placeToStop(row) }], advance)}
                  onSubmitText={(text, advance) => submitText(i, text, advance)}
                  onChangeMode={(mode) => replaceAt(i, [{ ...stop, mode }], false)}
                  onRemove={() => change(stops.filter((s) => s.id !== stop.id))}
                  onDragStart={remember}
                  onMove={(delta) => moveStop(i, delta)}
                />
              ))}
            </Reorder.Group>

            <div className="flex items-center gap-2 mt-2.5">
              <button
                type="button"
                onClick={addStop}
                className="inline-flex items-center gap-1.5 px-4 h-10 rounded-xl text-white text-sm font-semibold hover:opacity-95 transition-opacity cursor-pointer"
                style={{ backgroundColor: theme.primary }}
              >
                <Plus className="w-4 h-4" />
                Add a place
              </button>
              <button
                type="button"
                onClick={clearAll}
                className="px-3 h-10 rounded-xl text-sm font-medium text-[#55605A] hover:bg-[#F2F4F1] transition-colors cursor-pointer"
              >
                Clear all
              </button>
            </div>
            <p className="text-xs text-[#616D66] mt-3">
              {trip.isSample ? 'Sample trip. Clear it and add your own places. ' : ''}Drag a number to change the order.
            </p>
          </section>

          <section className="bg-white rounded-2xl border border-[#E5E9E4] shadow-2xs">
            <button
              type="button"
              onClick={() => setShowSettings((v) => !v)}
              aria-expanded={showSettings}
              className="w-full px-4 sm:px-5 h-14 flex items-center justify-between font-display text-base font-extrabold cursor-pointer"
            >
              Settings
              <ChevronDown
                className={`w-4.5 h-4.5 text-[#55605A] transition-transform duration-200 ${showSettings ? 'rotate-180' : ''}`}
              />
            </button>
            {showSettings && <SettingsPanel
                settings={settings}
                accentColor={look.routeColor}
                seconds={route?.duration ?? 0}
                onChange={updateSettings}
              />}
          </section>

          <p className="text-[11px] text-[#6B766F]">
            Road, bus and train distances follow roads from{' '}
            <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer" className="underline">
              © OpenStreetMap contributors
            </a>
            ; “~” marks an estimate. Flights and boats are straight-line. Places from{' '}
            <a href="https://www.geonames.org" target="_blank" rel="noreferrer" className="underline">
              GeoNames
            </a>{' '}
            (CC BY 4.0), map from Natural Earth.
          </p>
        </div>
      </main>

      {isShareOpen && route && (
        <ShareTripModal
          route={route}
          look={look}
          stops={stops}
          accentColor={theme.primary}
          onClose={() => setIsShareOpen(false)}
        />
      )}
    </div>
  );
};

interface SettingsPanelProps {
  settings: TripSettings;
  accentColor: string;
  /** Length of the finished video. */
  seconds: number;
  onChange: (patch: Partial<TripSettings>) => void;
}

const FIELD =
  'w-full h-11 px-3 rounded-xl border border-[#DCE1DB] bg-[#FAFBF9] text-base sm:text-sm font-medium text-[#111915] focus:outline-none focus:border-[#111915]';
const LABEL = 'block text-xs font-semibold text-[#55605A] mb-1.5';

const SettingsPanel: React.FC<SettingsPanelProps> = ({ settings, accentColor, seconds, onChange }) => (
  <div className="px-4 sm:px-5 pb-5 flex flex-col gap-4">
    <div>
      <span className={LABEL}>Map style</span>
      <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
        {(Object.keys(TRIP_STYLES) as Array<keyof typeof TRIP_STYLES>).map((key) => {
          const style = TRIP_STYLES[key];
          return (
            <button
              key={key}
              type="button"
              aria-pressed={settings.style === key}
              onClick={() => onChange({ style: key })}
              className={`rounded-xl p-1 text-xs font-semibold cursor-pointer ${
                settings.style === key ? 'ring-2 ring-[#111915]' : 'hover:bg-[#F2F4F1]'
              }`}
            >
              <svg viewBox="0 0 60 36" className="w-full rounded-lg mb-1" aria-hidden="true">
                <rect width="60" height="36" fill={style.sea} />
                <path d="M18 36C18 18 34 8 60 10V36Z" fill={style.land} stroke={style.shallow} strokeWidth="2" />
                <path d="M28 29L50 17" stroke={accentColor} strokeWidth="3.5" strokeLinecap="round" />
              </svg>
              {style.label}
            </button>
          );
        })}
      </div>
    </div>

    <div>
      <div className="flex items-baseline justify-between">
        <label htmlFor="trip-speed" className={LABEL}>
          Speed
        </label>
        {seconds > 0 && <span className="text-xs text-[#616D66] tabular-nums">{Math.round(seconds)} sec video</span>}
      </div>
      <input
        id="trip-speed"
        type="range"
        min={0.6}
        max={3}
        step={0.1}
        value={settings.speed}
        onChange={(e) => onChange({ speed: Number(e.target.value) })}
        className="trip-range w-full"
        style={{ color: accentColor }}
      />
      <div className="flex justify-between text-xs text-[#616D66] -mt-1" aria-hidden="true">
        <span>Slow</span>
        <span>Fast</span>
      </div>
    </div>

    <div>
      <label htmlFor="trip-title" className={LABEL}>
        Title on the video (optional)
      </label>
      <input
        id="trip-title"
        type="text"
        maxLength={40}
        value={settings.title}
        onChange={(e) => onChange({ title: e.target.value })}
        className={FIELD}
      />
    </div>

    <div className="grid grid-cols-2 gap-3">
      <div>
        <label htmlFor="trip-shape" className={LABEL}>
          Shape
        </label>
        <select
          id="trip-shape"
          value={settings.shape}
          onChange={(e) => onChange({ shape: e.target.value as TripShape })}
          className={FIELD}
        >
          {Object.entries(TRIP_SHAPES).map(([key, s]) => (
            <option key={key} value={key}>
              {s.label}
            </option>
          ))}
        </select>
      </div>
      <div>
        <label htmlFor="trip-unit" className={LABEL}>
          Distance
        </label>
        <select
          id="trip-unit"
          value={settings.unit}
          onChange={(e) => onChange({ unit: e.target.value as 'km' | 'mi' })}
          className={FIELD}
        >
          <option value="km">Kilometres</option>
          <option value="mi">Miles</option>
        </select>
      </div>
    </div>

    <div className="flex flex-col">
      {(
        [
          ['showDistance', 'Flash the distance on arrival'],
          ['showCities', 'Names of nearby cities'],
          ['showBorders', 'State and country borders'],
        ] as const
      ).map(([key, label]) => (
        <label key={key} className="flex items-center gap-3 min-h-10 text-sm font-medium cursor-pointer">
          <input
            type="checkbox"
            checked={settings[key]}
            onChange={(e) => onChange({ [key]: e.target.checked })}
            className="w-5 h-5"
            style={{ accentColor }}
          />
          {label}
        </label>
      ))}
    </div>
  </div>
);
