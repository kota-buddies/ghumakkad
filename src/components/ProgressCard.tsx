import React, { useId, useState } from 'react';
import { ChevronDown } from 'lucide-react';

interface ProgressCardProps {
  primaryLabel: string;
  secondaryLabel?: string;
  percentage: number;
  accentColor: string;
  ariaLabel: string;
  /** Optional checklist revealed by tapping the card's header (closed by default). */
  panel?: React.ReactNode;
  /** Accessible name for the expand button, e.g. "Show states and UTs list". */
  panelToggleLabel?: string;
  /** Starts with the checklist showing, where there is room for it. */
  defaultOpen?: boolean;
}

export const ProgressCard: React.FC<ProgressCardProps> = ({
  primaryLabel,
  secondaryLabel,
  percentage,
  accentColor,
  ariaLabel,
  panel,
  panelToggleLabel = 'Show list',
  defaultOpen = false,
}) => {
  const clampedPct = Math.max(0, Math.min(100, percentage));
  const [open, setOpen] = useState(defaultOpen);
  const panelId = useId();

  const header = (
    <span className="flex items-baseline justify-between gap-3 w-full">
      <span className="block min-w-0 text-left">
        <span className="block font-display text-base sm:text-lg font-extrabold tracking-tight text-[#111915] tabular-nums truncate">
          {primaryLabel}
        </span>
        {secondaryLabel && (
          <span className="block text-xs font-medium text-[#616D66] tabular-nums mt-0.5 truncate">
            {secondaryLabel}
          </span>
        )}
      </span>
      <span className="inline-flex items-center gap-1.5 shrink-0">
        <span
          className="font-display text-lg sm:text-xl font-extrabold tabular-nums"
          style={{ color: accentColor }}
        >
          {clampedPct}%
        </span>
        {panel && (
          <ChevronDown
            aria-hidden="true"
            className={`w-4.5 h-4.5 text-[#55605A] self-center transition-transform duration-200 ${
              open ? 'rotate-180' : ''
            }`}
          />
        )}
      </span>
    </span>
  );

  return (
    <div className="bg-white rounded-2xl border border-[#E5E9E4] shadow-2xs px-4 sm:px-5 py-3.5 sm:py-4">
      {panel ? (
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          aria-expanded={open}
          aria-controls={panelId}
          title={open ? 'Hide list' : panelToggleLabel}
          className="w-full block cursor-pointer rounded-lg -m-1 p-1 hover:bg-[#F6F8F5] transition-colors"
        >
          <span className="sr-only">{open ? 'Hide list' : panelToggleLabel}</span>
          {header}
        </button>
      ) : (
        header
      )}

      <div
        className="mt-3 h-2.5 w-full rounded-full bg-[#ECEFEF] overflow-hidden"
        role="progressbar"
        aria-valuenow={clampedPct}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-label={ariaLabel}
      >
        <div
          className="h-full rounded-full transition-all duration-300 ease-out"
          style={{
            width: `${clampedPct}%`,
            backgroundColor: accentColor,
          }}
        />
      </div>

      {panel && open && (
        <div id={panelId} className="mt-3.5">
          {panel}
        </div>
      )}
    </div>
  );
};
