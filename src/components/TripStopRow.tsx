import React, { useEffect, useRef, useState } from 'react';
import { ImagePlus, X } from 'lucide-react';
import { Reorder, useDragControls } from 'motion/react';
import type { TripMode, TripStop } from '../types/trip';
import { TRIP_MODES } from '../types/trip';
import type { PlaceIndex, PlaceRow } from '../utils/tripPlaces';
import type { StopPhoto } from '../utils/tripPhotos';
import { countryName, defaultMode, isPlaced, searchPlaces } from '../utils/tripPlaces';

interface TripStopRowProps {
  stop: TripStop;
  previous?: TripStop;
  index: number;
  isLast: boolean;
  places: PlaceIndex | null;
  accentColor: string;
  onPick: (row: PlaceRow, advance: boolean) => void;
  /** Free text: may hold several places, "by train", or coordinates. */
  onSubmitText: (text: string, advance: boolean) => void;
  onChangeMode: (mode: TripMode) => void;
  onRemove: () => void;
  onDragStart: () => void;
  onMove: (delta: -1 | 1) => void;
  /** This stop's photo: the traveller's own, or one found for the place */
  photo?: StopPhoto;
  onPhoto: (file: File) => void;
  onRemovePhoto: () => void;
}

const placeDetail = (row: PlaceRow) =>
  row[2] === 'country'
    ? 'Country'
    : [row[2] === 'region' ? 'State or region' : row[2], countryName(row[3])].filter(Boolean).join(', ');

export const TripStopRow: React.FC<TripStopRowProps> = ({
  stop,
  previous,
  index,
  isLast,
  places,
  accentColor,
  onPick,
  onSubmitText,
  onChangeMode,
  onRemove,
  onDragStart,
  onMove,
  photo,
  onPhoto,
  onRemovePhoto,
}) => {
  const fileRef = useRef<HTMLInputElement>(null);
  const controls = useDragControls();
  const stopText = stop.lat !== null && !stop.country ? stop.query : stop.name;
  const [text, setText] = useState(stopText);
  const [matches, setMatches] = useState<PlaceRow[]>([]);
  const [active, setActive] = useState(0);
  // Moving on to the next row blurs this one, which must not submit the same text twice
  const submitted = useRef(false);

  useEffect(() => {
    setText(stopText);
    setMatches([]);
  }, [stopText, stop.id]);

  const handleChange = (value: string) => {
    submitted.current = false;
    setText(value);
    setActive(0);
    const near = isPlaced(previous) ? previous : undefined;
    setMatches(places && value.trim().length > 1 ? searchPlaces(places, value, near).map((m) => m.row) : []);
  };

  const commit = (advance: boolean, picked?: PlaceRow) => {
    submitted.current = true;
    setMatches([]);
    if (picked) onPick(picked, advance);
    else if (text.trim() && text.trim() !== stopText) onSubmitText(text.trim(), advance);
    else if (text.trim() && advance) onSubmitText(text.trim(), true);
    else setText(stopText);
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      if (places) commit(true, matches[active]);
    } else if (e.key === 'Escape') {
      setMatches([]);
    } else if (matches.length && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
      e.preventDefault();
      const step = e.key === 'ArrowDown' ? 1 : -1;
      setActive((a) => (a + step + matches.length) % matches.length);
    }
  };

  const mode = stop.mode || (isPlaced(stop) && isPlaced(previous) ? defaultMode(previous, stop) : 'car');
  const notFound = stop.lat === null && stop.query !== '';
  const newCountry = stop.country && stop.country !== previous?.country ? countryName(stop.country) : '';
  const listId = `trip-matches-${stop.id}`;

  return (
    <Reorder.Item
      as="li"
      value={stop}
      dragListener={false}
      dragControls={controls}
      onDragStart={onDragStart}
      whileDrag={{ scale: 1.02, boxShadow: '0 10px 24px rgba(17,25,21,0.18)' }}
      className="relative bg-white rounded-xl py-1.5 flex items-start gap-2.5"
      style={{ zIndex: matches.length ? 20 : undefined }}
    >
      {!isLast && (
        <span
          aria-hidden="true"
          className="absolute left-[15px] top-9 -bottom-4 w-0.5 opacity-45"
          style={{ backgroundColor: accentColor }}
        />
      )}
      <button
        type="button"
        id={`trip-node-${stop.id}`}
        onPointerDown={(e) => controls.start(e)}
        onKeyDown={(e) => {
          if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
          e.preventDefault();
          onMove(e.key === 'ArrowUp' ? -1 : 1);
        }}
        aria-label={`Place ${index + 1}. Drag, or press the up and down arrow keys, to move it`}
        className="relative mt-1.5 w-8 h-8 rounded-full text-white text-xs font-bold tabular-nums shrink-0 cursor-grab active:cursor-grabbing touch-none select-none"
        style={{ backgroundColor: accentColor }}
      >
        {index + 1}
      </button>

      <div className="relative flex-1 min-w-0">
        <div className="flex items-center gap-1.5 sm:gap-2">
          <input
            id={`trip-stop-${stop.id}`}
            type="text"
            role="combobox"
            aria-expanded={matches.length > 0}
            aria-controls={listId}
            aria-label={`Place ${index + 1}`}
            autoComplete="off"
            placeholder="City or town"
            value={text}
            onChange={(e) => handleChange(e.target.value)}
            onKeyDown={handleKeyDown}
            onFocus={() => {
              submitted.current = false;
            }}
            onBlur={() => places && !submitted.current && commit(false)}
            className="flex-1 min-w-0 h-11 px-2 sm:px-3 rounded-xl border border-[#DCE1DB] bg-[#FAFBF9] text-base sm:text-sm font-medium text-[#111915] focus:outline-none focus:border-[#111915] focus:bg-white transition-colors"
          />
          {index > 0 && (
            <>
              <span className="hidden sm:inline text-xs text-[#616D66]">by</span>
              <select
                aria-label={`How you got to ${stop.name || `place ${index + 1}`}`}
                value={mode}
                onChange={(e) => onChangeMode(e.target.value as TripMode)}
                className="h-11 w-[78px] sm:w-24 px-1.5 sm:px-2 rounded-xl border border-[#DCE1DB] bg-white text-base sm:text-sm font-medium text-[#111915] cursor-pointer focus:outline-none focus:border-[#111915]"
              >
                {TRIP_MODES.map((m) => (
                  <option key={m.key} value={m.key}>
                    {(m.key === mode && m.short) || m.label}
                  </option>
                ))}
              </select>
            </>
          )}
          <input
            ref={fileRef}
            type="file"
            accept="image/*"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) onPhoto(file);
              e.target.value = '';
            }}
          />
          {photo ? (
            <span className="relative shrink-0">
              <button
                type="button"
                onClick={() => fileRef.current?.click()}
                aria-label={`Change the photo of ${stop.name || `place ${index + 1}`}`}
                title={photo.auto ? 'Found on Wikipedia. Tap to use your own.' : 'Your photo. Tap to change.'}
                className="block w-9 sm:w-11 h-11 rounded-xl overflow-hidden border-2 cursor-pointer"
                style={{ borderColor: accentColor }}
              >
                <img src={photo.url} alt="" className="w-full h-full object-cover" />
              </button>
              {!photo.auto && <button
                type="button"
                onClick={onRemovePhoto}
                aria-label={`Remove the photo of ${stop.name || `place ${index + 1}`}`}
                className="absolute -top-1.5 -right-1.5 w-5 h-5 rounded-full bg-[#111915] text-white flex items-center justify-center cursor-pointer"
              >
                <X className="w-3 h-3" />
              </button>}
            </span>
          ) : (
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              aria-label={`Add a photo of ${stop.name || `place ${index + 1}`}`}
              title="Add a photo"
              className="w-9 sm:w-11 h-11 rounded-xl border border-dashed border-[#C9D0C8] flex items-center justify-center text-[#55605A] hover:bg-[#F2F4F1] transition-colors cursor-pointer shrink-0"
            >
              <ImagePlus className="w-4.5 h-4.5" />
            </button>
          )}
          <button
            type="button"
            onClick={onRemove}
            aria-label={`Remove ${stop.name || `place ${index + 1}`}`}
            className="w-7 sm:w-9 h-11 rounded-xl flex items-center justify-center text-[#6B766F] hover:text-[#B91C1C] hover:bg-[#FEECEC] transition-colors cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {notFound ? (
          <p className="text-xs font-medium text-[#B91C1C] mt-1.5">
            Not found. Try the nearest town, or add coordinates, like “Hidden falls 32.01, 77.31”.
          </p>
        ) : (
          newCountry && <p className="text-xs text-[#616D66] mt-1 px-0.5">{newCountry}</p>
        )}

        {matches.length > 0 && (
          <ul
            id={listId}
            role="listbox"
            className="absolute z-20 left-0 right-0 top-12 bg-white rounded-xl border border-[#DCE1DB] shadow-lg overflow-hidden"
          >
            {matches.map((row, i) => (
              <li
                key={`${row[0]}-${row[2]}-${row[3]}`}
                role="option"
                aria-selected={i === active}
                onPointerDown={(e) => {
                  e.preventDefault(); // keep focus so blur doesn't submit the half-typed text
                  commit(false, row);
                }}
                onPointerEnter={() => setActive(i)}
                className={`px-3 py-2.5 text-sm font-semibold cursor-pointer ${i === active ? 'bg-[#F2F4F1]' : ''}`}
              >
                {row[0]} <span className="text-xs font-normal text-[#616D66]">{placeDetail(row)}</span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </Reorder.Item>
  );
};
