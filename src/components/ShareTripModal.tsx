import React, { useEffect, useRef, useState } from 'react';
import { Check, Download, Image as ImageIcon, X } from 'lucide-react';
import type { TripLook, TripRoute } from '../utils/tripMap';
import { drawTrip } from '../utils/tripScene';
import { renderTripVideo } from '../utils/tripVideo';

interface ShareTripModalProps {
  route: TripRoute;
  look: TripLook;
  accentColor: string;
  onClose: () => void;
}

export const ShareTripModal: React.FC<ShareTripModalProps> = ({ route, look, accentColor, onClose }) => {
  // The trip can't change while this is open, so keep the version it was opened with
  const [trip] = useState({ route, look });
  /** How far along the video is, or null when none is being made. */
  const [progress, setProgress] = useState<number | null>(null);
  const [video, setVideo] = useState<File | null>(null);
  const [failed, setFailed] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const pictureRef = useRef<HTMLCanvasElement>(null);
  const abortRef = useRef<AbortController | null>(null);

  const { width, height } = trip.route.size;

  // The window shows the last frame, which is also the picture to save
  useEffect(() => {
    const picture = pictureRef.current?.getContext('2d');
    if (picture) drawTrip(picture, trip.route, trip.look, trip.route.duration);
    return () => abortRef.current?.abort();
  }, [trip]);

  const download = (blob: Blob, name: string) => {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1500);
  };

  const handleSavePicture = () => {
    pictureRef.current?.toBlob((blob) => {
      if (blob) download(blob, 'mapmasala-trip.png');
      setFeedback(blob ? 'Saved the picture.' : 'Could not make the picture. Please try again.');
    }, 'image/png');
  };

  /** The video is only made when asked for, then kept so it can be saved again at once. */
  const handleSaveVideo = async () => {
    setFeedback(null);
    let file = video;
    if (!file) {
      const abort = new AbortController();
      abortRef.current = abort;
      setFailed(false);
      setProgress(0);
      try {
        const blob = await renderTripVideo({
          width,
          height,
          duration: trip.route.duration,
          draw: (ctx, t) => drawTrip(ctx, trip.route, trip.look, t),
          onProgress: setProgress,
          signal: abort.signal,
        });
        if (abort.signal.aborted) return;
        if (blob) file = new File([blob], `mapmasala-trip.${blob.type.split('/')[1]}`, { type: blob.type });
      } catch (err) {
        if (abort.signal.aborted) return;
        console.error(err);
      }
      setProgress(null);
      if (!file) return setFailed(true);
      setVideo(file);
    }
    download(file, file.name);
    setFeedback('Saved the video.');
  };

  const percent = Math.round((progress ?? 0) * 100);

  return (
    <div
      className="fixed inset-0 z-50 flex flex-col bg-[#FFF6E3] text-[#111915] overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-label="Share your trip"
    >
      <div className="w-full max-w-4xl mx-auto px-4 sm:px-6 py-4 flex items-center justify-between gap-4 shrink-0">
        <div>
          <h2 className="font-display text-lg font-bold">Share your trip</h2>
          <p className="text-xs text-[#55605A]">{width} × {height}</p>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close trip video"
          className="w-11 h-11 rounded-xl bg-white border border-[#E9DFC6] hover:bg-[#FBF1DA] flex items-center justify-center transition-colors cursor-pointer"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      <div className="flex-1 w-full max-w-4xl mx-auto px-4 sm:px-6 pb-8 flex flex-col md:flex-row items-center justify-center gap-6 md:gap-10">
        <div
          className={`relative w-full rounded-[26px] overflow-hidden shadow-[0_10px_36px_rgba(60,40,10,0.2)] shrink-0 ${
            width > height ? 'max-w-[640px]' : 'max-w-[330px]'
          }`}
          style={{
            aspectRatio: `${width} / ${height}`,
            // Keeps the buttons on screen on short phones
            width: `min(100%, max(200px, calc((100svh - 300px) * ${width / height})))`,
          }}
        >
          <canvas
            ref={pictureRef}
            width={width}
            height={height}
            role="img"
            aria-label="The final picture of your trip"
            className="absolute inset-0 w-full h-full"
          />
        </div>

        <div className="w-full max-w-[360px] flex flex-col gap-3">
          {progress !== null && (
            <div role="status">
              <p className="text-sm font-semibold">Making your video… {percent}%</p>
              <p className="text-xs text-[#55605A] mt-0.5">Keep this page open.</p>
              <div className="mt-3 h-2.5 rounded-full bg-[#EADFC6] overflow-hidden">
                <div
                  className="h-full rounded-full transition-all"
                  style={{ width: `${percent}%`, backgroundColor: accentColor }}
                />
              </div>
            </div>
          )}
          {failed && (
            <p role="alert" className="text-sm">
              This browser could not make the video. Try a recent Chrome, Edge or Safari. You can still save the picture.
            </p>
          )}

          {progress === null && (
            <button
              type="button"
              onClick={handleSaveVideo}
              className="w-full h-12 rounded-xl text-white font-semibold text-sm flex items-center justify-center gap-2 transition-all hover:opacity-95 active:scale-[0.99] cursor-pointer"
              style={{ backgroundColor: accentColor }}
            >
              <Download className="w-4 h-4" />
              Save video
            </button>
          )}
          <button
            type="button"
            onClick={handleSavePicture}
            className="w-full h-12 rounded-xl bg-white border border-[#E9DFC6] hover:bg-[#FBF1DA] active:scale-[0.99] text-[#111915] font-semibold text-sm flex items-center justify-center gap-2 transition-all cursor-pointer"
          >
            <ImageIcon className="w-4 h-4" />
            Save picture
          </button>

          {feedback && (
            <p role="status" className="text-xs text-[#55605A] flex items-center justify-center gap-1.5 text-center">
              <Check className="w-3.5 h-3.5 shrink-0" />
              <span>{feedback}</span>
            </p>
          )}
        </div>
      </div>
    </div>
  );
};
