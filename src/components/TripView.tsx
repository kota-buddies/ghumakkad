import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown, Pause, Play, Plus, Undo2 } from 'lucide-react';
import { Reorder } from 'motion/react';
import { useTripRoads } from '../hooks/useTripRoads';
import { WIDE_SCREEN, useTripStore } from '../hooks/useTripStore';
import type { UserProfile } from '../types/map';
import type { TripSettings, TripShape, TripStop } from '../types/trip';
import { TRIP_SHAPES, fullSize } from '../types/trip';
import { getMapTheme } from '../utils/colors';
import type { TripMap, TripRoute } from '../utils/tripMap';
import { TRIP_STYLES, buildEmptyRoute, buildTripRoute, loadTripMap } from '../utils/tripMap';
import { onWiped } from '../utils/redraw';
import { findAutoPhotos, loadPhotos, photoFor, removePhoto, savePhoto, usePhotosVersion } from '../utils/tripPhotos';
import { drawTrip } from '../utils/tripScene';
import { isPlaced, newStop, parseStops, placeToStop, resolveStop } from '../utils/tripPlaces';
import type { AppView } from './AppHeader';
import { AppHeader } from './AppHeader';
import { ShareTripModal } from './ShareTripModal';
import { TripStopRow } from './TripStopRow';

/** The preview never draws more pixels than this, to stay smooth; the saved video is always full size. */
const PREVIEW_PIXELS = window.matchMedia(WIDE_SCREEN).matches ? 1_500_000 : 650_000;

interface TripViewProps {
  profile: UserProfile;
  onChangeView: (view: AppView) => void;
  onOpenProfile: () => void;
}

const LIST_WIDTH_KEY = 'ghumakkad_trip_list_width';
const LIST_MIN = 300;

const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

export const TripView: React.FC<TripViewProps> = ({ profile, onChangeView, onOpenProfile }) => {
  const { trip, setStops, remember, undo, canUndo, updateSettings } = useTripStore();
  const { stops, settings } = trip;
  const roadsVersion = useTripRoads(stops);
  const theme = useMemo(() => getMapTheme(profile.mapColor), [profile.mapColor]);
  const photosVersion = usePhotosVersion();
  useEffect(() => {
    void loadPhotos(stops.map((s) => s.id));
    // Once, with the stops the page opened with
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    if (settings.autoPhotos) findAutoPhotos(stops);
  }, [stops, settings.autoPhotos, photosVersion]);

  const [map, setMap] = useState<TripMap | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [route, setRoute] = useState<TripRoute | null>(null);
  const [playing, setPlaying] = useState(
    () => !window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
  const [isShareOpen, setIsShareOpen] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [focusId, setFocusId] = useState<string | null>(null);

  // The list on the left can be dragged wider or narrower on wide screens; the width is remembered
  const [listWidth, setListWidth] = useState(() => Number(localStorage.getItem(LIST_WIDTH_KEY)) || 380);
  const mainRef = useRef<HTMLElement>(null);
  const fitListWidth = (px: number) => Math.round(Math.max(LIST_MIN, Math.min(px, window.innerWidth * 0.65)));
  useEffect(() => {
    localStorage.setItem(LIST_WIDTH_KEY, String(listWidth));
  }, [listWidth]);
  const startListDrag = (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    const handle = e.currentTarget;
    handle.setPointerCapture(e.pointerId);
    const left = mainRef.current?.getBoundingClientRect().left ?? 0;
    const move = (ev: PointerEvent) => setListWidth(fitListWidth(ev.clientX - left));
    const stop = () => {
      handle.removeEventListener('pointermove', move);
      handle.removeEventListener('pointerup', stop);
      handle.removeEventListener('pointercancel', stop);
      document.body.style.cursor = '';
    };
    document.body.style.cursor = 'col-resize';
    handle.addEventListener('pointermove', move);
    handle.addEventListener('pointerup', stop);
    handle.addEventListener('pointercancel', stop);
  };

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const seekRef = useRef<HTMLInputElement>(null);
  const clockRef = useRef<HTMLSpanElement>(null);
  const timeRef = useRef(0);

  // On wide screens the map takes all the space beside the list
  const [isWide, setIsWide] = useState(() => window.matchMedia(WIDE_SCREEN).matches);
  const [space, setSpace] = useState({ width: 1280, height: 720 });
  const spaceRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!spaceRef.current) return;
    const observer = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect;
      setIsWide(window.matchMedia(WIDE_SCREEN).matches);
      if (width && height) setSpace({ width, height });
    });
    observer.observe(spaceRef.current);
    return () => observer.disconnect();
  }, []);

  const shape: TripShape = settings.shape === 'full' && !isWide ? '9:16' : settings.shape;
  const { width: videoWidth, height: videoHeight } = shape === 'full' ? fullSize(space.width, space.height) : TRIP_SHAPES[shape];
  const size = useMemo(() => ({ width: videoWidth, height: videoHeight }), [videoWidth, videoHeight]);
  const ratio = videoWidth / videoHeight;
  const boxWidth = Math.min(space.width - 48, (space.height - 48) * ratio);

  const loadMap = useCallback(() => {
    setLoadError(false);
    // Canvas text doesn't make the browser fetch a font, so ask for the handwriting one
    Promise.all([loadTripMap(), document.fonts.ready, document.fonts.load('600 46px Caveat').catch(() => [])])
      .then(([loaded]) => setMap(loaded))
      .catch((err) => {
        console.error(err);
        setLoadError(true);
      });
  }, []);
  useEffect(loadMap, [loadMap]);

  // Rebuild shortly after the last change, so dragging and typing stay smooth
  const { speed, title } = settings;
  useEffect(() => {
    if (!map) return;
    const timer = window.setTimeout(
      () => setRoute(buildTripRoute(map, stops, settings, size) ?? buildEmptyRoute(map, settings, size)),
      120
    );
    return () => window.clearTimeout(timer);
    // Only these settings change the route itself; the rest are read while drawing
  }, [map, stops, roadsVersion, size, speed, title]);

  const look = useMemo(
    () => ({ settings, routeColor: (TRIP_STYLES[settings.style] ?? TRIP_STYLES.journal).route, photo: (s: TripStop) => photoFor(s, settings.autoPhotos) }),
    // photosVersion: a new look redraws the preview when a photo arrives
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [settings, theme, photosVersion]
  );

  // The preview keeps the exact shape of the video, as large as the space allows
  const previewScale = Math.min(1, Math.sqrt(PREVIEW_PIXELS / (size.width * size.height)));
  const canvasWidth = Math.round(size.width * previewScale);
  const canvasHeight = Math.round(size.height * previewScale);

  const paint = useCallback(() => {
    const ctx = canvasRef.current?.getContext('2d');
    if (!ctx) return;
    const duration = route?.duration ?? 0;
    if (timeRef.current > duration) timeRef.current = 0;
    drawTrip(ctx, route, look, timeRef.current);
    if (seekRef.current) seekRef.current.value = String(duration ? (timeRef.current / duration) * 1000 : 0);
    if (clockRef.current) clockRef.current.textContent = `${clock(timeRef.current)} / ${clock(duration)}`;
  }, [route, look]);

  useEffect(() => (canvasRef.current ? onWiped(canvasRef.current, paint) : undefined), [paint]);

  useEffect(() => {
    paint();
    if (!playing || !route?.duration || isShareOpen) return;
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
  }, [paint, playing, route, isShareOpen, canvasWidth, canvasHeight]);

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
  const canPlay = Boolean(route?.duration);

  return (
    <div className="min-h-screen md:h-svh flex flex-col bg-[#FFF6E3] text-[#111915]">
      <AppHeader
        view="trip"
        onChangeView={onChangeView}
        profileName={profile.name}
        onOpenProfile={onOpenProfile}
        onShare={() => setIsShareOpen(true)}
        shareLabel="Share my trip"
        shareDisabled={!canShare}
      />

      <main
        ref={mainRef}
        className="flex-1 min-h-0 w-full flex flex-col md:flex-row-reverse"
        style={{ '--list-w': `${listWidth}px` } as React.CSSProperties}
      >
        {/* Preview */}
        <section aria-label="Preview" className="md:flex-1 min-w-0 flex flex-col px-4 pt-3.5 md:p-0">
          <div ref={spaceRef} className="md:flex-1 min-h-0 flex items-center justify-center md:bg-[#BFE9E4] md:overflow-hidden">
          <div
            className={`relative overflow-hidden bg-[#5CCBCB] ${
              shape === 'full'
                ? ''
                : shape === '9:16'
                  ? // Framed like a phone, as that is where this size is watched
                    'rounded-3xl border-[3px] border-[#111915] shadow-[5px_6px_0_#111915]'
                  : 'rounded-xl shadow-[0_6px_24px_rgba(60,40,10,0.18)]'
            } ${isWide ? '' : 'trip-preview'}`}
            style={
              shape === 'full'
                ? { width: '100%', height: '100%' }
                : { aspectRatio: `${videoWidth} / ${videoHeight}`, ['--ratio' as string]: ratio, width: isWide ? boxWidth : undefined }
            }
          >
            <canvas
              ref={canvasRef}
              width={canvasWidth}
              height={canvasHeight}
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
          </div>
          <div className="mt-2.5 md:mt-0 md:px-4 md:py-2 md:bg-white md:border-t md:border-[#E2E6E1] flex flex-wrap items-center gap-x-3 gap-y-1.5">
            <button
              type="button"
              onClick={() => setPlaying((p) => !p)}
              disabled={!canPlay}
              aria-label={playing && canPlay ? 'Pause' : 'Play'}
              className="w-11 h-11 rounded-full bg-white border border-[#DCE1DB] flex items-center justify-center hover:bg-[#F2F4F1] transition-colors cursor-pointer shrink-0 disabled:opacity-40 disabled:pointer-events-none"
            >
              {playing && canPlay ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4 translate-x-px" />}
            </button>
            <input
              ref={seekRef}
              type="range"
              min={0}
              max={1000}
              defaultValue={0}
              disabled={!canPlay}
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
            <div role="group" aria-label="Video size" className="w-full lg:w-auto flex gap-1 p-1 rounded-xl bg-[#F1ECDD]">
              {([...(isWide ? ['full'] : []), ...Object.keys(TRIP_SHAPES)] as TripShape[]).map((key) => (
                <button
                  key={key}
                  type="button"
                  aria-pressed={shape === key}
                  title={key === 'full' ? 'The shape of your window' : TRIP_SHAPES[key].hint}
                  onClick={() => updateSettings({ shape: key })}
                  className={`flex-1 px-2.5 h-9 rounded-lg text-xs font-bold tabular-nums cursor-pointer transition-colors ${
                    shape === key ? 'bg-[#111915] text-white' : 'text-[#55605A] hover:bg-white'
                  }`}
                >
                  {key === 'full' ? 'Full' : key}
                </button>
              ))}
            </div>
          </div>
        </section>

        {/* Places and settings */}
        {/* Drag handle between the list and the preview (row-reverse puts it between them) */}
        <div
          role="separator"
          aria-orientation="vertical"
          aria-label="Resize the list of places"
          aria-valuenow={listWidth}
          aria-valuemin={LIST_MIN}
          tabIndex={0}
          onPointerDown={startListDrag}
          onDoubleClick={() => setListWidth(380)}
          onKeyDown={(e) => {
            if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
              e.preventDefault();
              setListWidth((w) => fitListWidth(w + (e.key === 'ArrowRight' ? 24 : -24)));
            }
          }}
          title="Drag to resize. Double-click to reset."
          className="hidden md:flex w-2.5 shrink-0 cursor-col-resize items-center justify-center group touch-none focus:outline-none bg-[#FFF6E3] hover:bg-[#F1E6CC] focus-visible:bg-[#F1E6CC] transition-colors"
        >
          <span className="w-1 h-12 rounded-full bg-[#D9CBA8] group-hover:bg-[#111915] group-focus-visible:bg-[#111915] transition-colors" />
        </div>

        <div className="flex flex-col gap-3 min-w-0 px-4 py-4 md:w-(--list-w) md:shrink-0 md:overflow-y-auto md:border-r md:border-[#E9DFC6] subtle-scroll">
          <section className="bg-white rounded-2xl border border-[#E5E9E4] shadow-2xs px-4 sm:px-5 py-4">
            <label htmlFor="trip-title" className={LABEL}>
              Title on the video (optional)
            </label>
            <input
              id="trip-title"
              type="text"
              maxLength={40}
              value={settings.title}
              onChange={(e) => updateSettings({ title: e.target.value })}
              className={`${FIELD} mb-4`}
            />

            <div className="flex items-center justify-between gap-3 min-h-9 mb-1.5">
              <h2 className="font-display text-base sm:text-lg font-extrabold tracking-tight">Places visited</h2>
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
                  photo={photoFor(stop, settings.autoPhotos)}
                  onPhoto={(file) => void savePhoto(stop.id, file).catch(() => alert('That photo could not be opened.'))}
                  onRemovePhoto={() => void removePhoto(stop.id)}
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
              Drag a number to change the order.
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
            ; “~” marks an estimate. Flights, helicopters and boats are straight-line. Places from{' '}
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
      <div className="grid grid-cols-4 gap-2">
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

    <div className="flex flex-col">
      {(
        [
          ['showDistance', 'Distance counter'],
          ['showCities', 'Names of nearby cities'],
          ['showBorders', 'State and country borders'],
          ['autoPhotos', 'Photos of places from Wikipedia'],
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
