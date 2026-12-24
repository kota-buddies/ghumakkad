import React from 'react';
import { Map as MapIcon, Route, Share2 } from 'lucide-react';

export type AppView = 'trip' | 'map';

interface AppHeaderProps {
  view: AppView;
  onChangeView: (view: AppView) => void;
  profileName: string;
  onOpenProfile: () => void;
  onShare: () => void;
  shareLabel: string;
  shareDisabled?: boolean;
}

const TABS = [
  { key: 'trip', label: 'Trip video', Icon: Route },
  { key: 'map', label: 'My map', Icon: MapIcon },
] as const;

export const AppHeader: React.FC<AppHeaderProps> = ({
  view,
  onChangeView,
  profileName,
  onOpenProfile,
  onShare,
  shareLabel,
  shareDisabled = false,
}) => {
  const parts = profileName.trim().split(/\s+/).filter(Boolean);
  const initials = (
    parts.length >= 2 ? parts[0][0] + parts[1][0] : profileName.slice(0, 2) || 'TR'
  ).toUpperCase();

  return (
    <header className="sticky top-0 z-30 bg-[#F6F7F5]/94 backdrop-blur-md border-b border-[#E2E6E1]">
      <div className="max-w-5xl mx-auto px-4 sm:px-6 min-h-15 py-2.5 flex flex-wrap items-center justify-between gap-x-3 gap-y-2.5">
        <h1 className="font-display text-xl sm:text-2xl font-extrabold tracking-tight text-[#111915] whitespace-nowrap shrink-0">
          Ghumakkad
        </h1>

        <nav
          aria-label="Sections"
          className="order-last sm:order-none w-full sm:w-auto grid grid-cols-2 p-1 rounded-xl bg-[#E8ECE7] border border-[#DCE2DB]"
        >
          {TABS.map(({ key, label, Icon }) => (
            <button
              key={key}
              type="button"
              aria-current={view === key ? 'page' : undefined}
              onClick={() => onChangeView(key)}
              className={`inline-flex items-center justify-center gap-1.5 px-4 h-9 rounded-lg text-xs sm:text-sm font-semibold transition-all whitespace-nowrap cursor-pointer ${
                view === key ? 'bg-white text-[#111915] shadow-xs' : 'text-[#55605A] hover:text-[#111915]'
              }`}
            >
              <Icon className="w-4 h-4" />
              {label}
            </button>
          ))}
        </nav>

        <div className="flex items-center gap-2 sm:gap-2.5 shrink-0">
          <button
            type="button"
            onClick={onShare}
            disabled={shareDisabled}
            className="inline-flex items-center gap-1.5 px-3.5 sm:px-4 h-10 rounded-xl text-white text-xs sm:text-sm font-semibold transition-all hover:opacity-95 active:scale-[0.98] whitespace-nowrap shrink-0 cursor-pointer shadow-xs disabled:opacity-40 disabled:cursor-not-allowed"
            style={{ background: 'linear-gradient(135deg, #2E1437 0%, #99432B 100%)' }}
          >
            <Share2 className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
            <span className="sm:hidden">Share</span>
            <span className="hidden sm:inline">{shareLabel}</span>
          </button>

          <button
            type="button"
            onClick={onOpenProfile}
            aria-label={`Edit profile for ${profileName}`}
            title={`${profileName} · Change display name or map colour`}
            className="w-10 h-10 rounded-full bg-[#111915] text-white font-display font-bold text-xs flex items-center justify-center shadow-xs hover:bg-[#232F28] active:scale-95 transition-all cursor-pointer shrink-0"
          >
            {initials}
          </button>
        </div>
      </div>
    </header>
  );
};
