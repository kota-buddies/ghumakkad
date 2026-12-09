import React, { useState } from 'react';
import { Check, X } from 'lucide-react';
import type { MapColorKey, UserProfile } from '../types/map';
import { MAP_COLOR_LIST, getMapTheme } from '../utils/colors';

interface ProfileModalProps {
  profile: UserProfile;
  onSave: (patch: Partial<UserProfile>) => void;
  onClose: () => void;
}

export const ProfileModal: React.FC<ProfileModalProps> = ({ profile, onSave, onClose }) => {
  const [name, setName] = useState(profile.name);
  const [mapColor, setMapColor] = useState<MapColorKey>(profile.mapColor);

  const activeTheme = getMapTheme(mapColor);

  const handleSelectColor = (key: MapColorKey) => {
    setMapColor(key);
    // Apply immediately so the user sees all previously colored states/districts recolor live
    onSave({ mapColor: key });
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = name.trim() || 'Traveller';
    onSave({
      name: cleanName.slice(0, 36),
      mapColor,
    });
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 backdrop-blur-xs p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Edit traveller profile"
      onClick={onClose}
    >
      <div
        className="w-full max-w-sm bg-white rounded-2xl border border-[#E2E6E1] shadow-xl p-6"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between mb-5">
          <h2 className="font-display text-lg font-bold text-[#111915]">Profile</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close profile dialog"
            className="w-10 h-10 -mr-2 rounded-xl flex items-center justify-center text-[#55605A] hover:text-[#111915] hover:bg-[#F2F4F1] transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-5">
          <div>
            <label
              htmlFor="profile-name"
              className="block text-xs font-semibold text-[#55605A] mb-1.5"
            >
              Display Name
            </label>
            <input
              id="profile-name"
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              maxLength={36}
              placeholder="Your display name"
              className="w-full h-11 px-3.5 rounded-xl border border-[#DCE1DB] bg-[#FAFBF9] text-sm text-[#111915] focus:outline-none focus:border-[#111915] focus:bg-white transition-colors"
            />
          </div>

          <div>
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs font-semibold text-[#55605A]">Map fill colour</span>
              <span className="text-xs font-medium text-[#111915]">{activeTheme.label}</span>
            </div>
            <p className="text-[11px] text-[#6B766F] mb-3">
              Applies instantly to all visited states, districts, and your Share Card.
            </p>
            <div className="grid grid-cols-6 gap-2">
              {MAP_COLOR_LIST.map((theme) => {
                const isSelected = mapColor === theme.key;
                return (
                  <button
                    key={theme.key}
                    type="button"
                    onClick={() => handleSelectColor(theme.key)}
                    aria-label={`Choose ${theme.label} map colour`}
                    aria-pressed={isSelected}
                    title={theme.label}
                    className={`h-11 rounded-xl flex items-center justify-center transition-transform cursor-pointer ${
                      isSelected ? 'ring-2 ring-offset-2 ring-[#111915] scale-105' : 'hover:scale-105'
                    }`}
                    style={{ backgroundColor: theme.primary }}
                  >
                    {isSelected && <Check className="w-4 h-4 text-white stroke-[2.75]" />}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="px-4 h-10 rounded-xl text-sm font-medium text-[#55605A] hover:bg-[#F2F4F1] transition-colors cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-5 h-10 rounded-xl text-sm font-semibold text-white transition-opacity hover:opacity-95 cursor-pointer"
              style={{ backgroundColor: activeTheme.primary }}
            >
              Save
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
