import { Suspense, lazy, useEffect, useState } from 'react';
import type { AppView } from './components/AppHeader';
import { IndiaMapView } from './components/IndiaMapView';
import { OpenInChrome } from './components/OpenInChrome';
import { ProfileModal } from './components/ProfileModal';
import { StateDetailView } from './components/StateDetailView';
import { useTravelStore } from './hooks/useTravelStore';
import type { IndiaMapDataset } from './types/map';
import { loadIndiaMapDataset } from './utils/indiaMapData';

// Loaded on demand: the map tracker doesn't need the video code
const TripView = lazy(() =>
  import('./components/TripView').then((m) => ({ default: m.TripView }))
);
const ShareCardModal = lazy(() =>
  import('./components/ShareCardModal').then((m) => ({ default: m.ShareCardModal }))
);

const viewFromHash = (): AppView => (window.location.hash === '#map' ? 'map' : 'trip');

export default function App() {
  const [view, setView] = useState<AppView>(viewFromHash);
  const [dataset, setDataset] = useState<IndiaMapDataset | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [activeStateId, setActiveStateId] = useState<string | null>(null);
  const [isShareOpen, setIsShareOpen] = useState(false);
  const [isProfileOpen, setIsProfileOpen] = useState(false);

  const {
    data,
    toggleStateVisited,
    toggleDistrictVisited,
    setDistrictNote,
    setLayerMode,
    toggleShowNames,
    updateProfile,
    resetAllMap,
    resetStateDistricts,
    restoreVisited,
  } = useTravelStore();

  // The section lives in the address, so links and the back button work
  useEffect(() => {
    const syncView = () => setView(viewFromHash());
    window.addEventListener('hashchange', syncView);
    return () => window.removeEventListener('hashchange', syncView);
  }, []);
  const changeView = (next: AppView) => {
    window.location.hash = next;
    window.scrollTo(0, 0);
  };

  useEffect(() => {
    let active = true;
    loadIndiaMapDataset()
      .then((loaded) => {
        if (active) setDataset(loaded);
      })
      .catch((err) => {
        if (active) {
          setLoadError(
            err instanceof Error ? err.message : 'Unable to load official India map boundaries.'
          );
        }
      });
    return () => {
      active = false;
    };
  }, []);

  // The trip video has its own map, so it never waits for the India boundaries
  if (view === 'map' && loadError) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#F6F7F5] p-6">
        <div className="max-w-sm w-full bg-white rounded-2xl border border-[#E2E6E1] p-6 text-center">
          <h1 className="font-display text-lg font-bold text-[#111915]">Map data unavailable</h1>
          <p className="text-sm text-[#55605A] mt-2">{loadError}</p>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="mt-4 px-5 h-10 rounded-xl bg-[#16804D] text-white text-sm font-semibold hover:bg-[#126C40] transition-colors cursor-pointer"
          >
            Reload
          </button>
        </div>
      </div>
    );
  }

  if (view === 'map' && !dataset) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-[#F6F7F5] p-6">
        <div className="w-10 h-10 rounded-full border-2 border-[#DCE2DB] border-t-[#16804D] animate-spin" />
        <p className="mt-4 font-display text-base font-semibold text-[#111915]">SafarStory</p>
        <p className="text-xs text-[#6B766F] mt-1">Loading India states &amp; districts…</p>
      </div>
    );
  }

  const mapProfile = { ...data.profile, mapColor: data.profile.visitedColor };
  const activeStateFeature = activeStateId && dataset ? dataset.statesById[activeStateId] ?? null : null;

  return (
    <>
      <OpenInChrome />
      {view === 'trip' ? (
        <Suspense fallback={<div className="min-h-screen bg-[#F6F7F5]" />}>
          <TripView
            profile={data.profile}
            onChangeView={changeView}
            onOpenProfile={() => setIsProfileOpen(true)}
          />
        </Suspense>
      ) : activeStateFeature && dataset ? (
        <StateDetailView
          dataset={dataset}
          stateFeature={activeStateFeature}
          isStateVisited={Boolean(data.visitedStates[activeStateFeature.properties.id])}
          visitedDistricts={data.visitedDistricts}
          districtNotes={data.districtNotes}
          mapColor={data.profile.visitedColor}
          showNames={data.showNames}
          onBack={() => setActiveStateId(null)}
          onToggleStateVisited={toggleStateVisited}
          onToggleDistrictVisited={toggleDistrictVisited}
          onSaveDistrictNote={setDistrictNote}
          onToggleShowNames={toggleShowNames}
          onResetStateDistricts={resetStateDistricts}
          onRestoreDistricts={(prevDistricts) =>
            restoreVisited(data.visitedStates, prevDistricts)
          }
        />
      ) : dataset ? (
        <IndiaMapView
          dataset={dataset}
          layerMode={data.layerMode}
          showNames={data.showNames}
          visitedStates={data.visitedStates}
          visitedDistricts={data.visitedDistricts}
          stateNotes={data.stateNotes}
          districtNotes={data.districtNotes}
          profile={mapProfile}
          onChangeLayerMode={setLayerMode}
          onToggleShowNames={toggleShowNames}
          onToggleStateVisited={toggleStateVisited}
          onToggleDistrictVisited={toggleDistrictVisited}
          onOpenStateDetail={(stateId) => setActiveStateId(stateId)}
          onOpenShareCard={() => setIsShareOpen(true)}
          onOpenProfile={() => setIsProfileOpen(true)}
          onChangeView={changeView}
          onResetAllMap={resetAllMap}
          onRestoreVisited={restoreVisited}
        />
      ) : null}

      {isShareOpen && dataset && (
        <Suspense fallback={null}>
          <ShareCardModal
            dataset={dataset}
            layerMode={data.layerMode}
            visitedStates={data.visitedStates}
            visitedDistricts={data.visitedDistricts}
            profile={mapProfile}
            onClose={() => setIsShareOpen(false)}
          />
        </Suspense>
      )}

      {isProfileOpen && (
        <ProfileModal
          profile={data.profile}
          onSave={(next) =>
            updateProfile(next.mapColor === data.profile.mapColor ? next : { ...next, visitedColor: next.mapColor })
          }
          onClose={() => setIsProfileOpen(false)}
        />
      )}
    </>
  );
}
