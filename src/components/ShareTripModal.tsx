import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Check, Copy, Download, Image as ImageIcon, Instagram, X } from 'lucide-react';
import type { TripStop } from '../types/trip';
import { TRIP_SHAPES } from '../types/trip';
import type { TripLook, TripRoute } from '../utils/tripMap';
import { describeStats, drawTripFrame } from '../utils/tripMap';
import { isPlaced } from '../utils/tripPlaces';
import { renderTripVideo } from '../utils/tripVideo';

interface ShareTripModalProps {
  route: TripRoute;
  look: TripLook;
  stops: TripStop[];
  accentColor: string;
  onClose: () => void;
}

export const ShareTripModal: React.FC<ShareTripModalProps> = ({ route, look, stops, accentColor, onClose }) => {
  // The trip can't change while this is open, so keep the version it was opened with
  const [trip] = useState({ route, look, stops });
  const [progress, setProgress] = useState(0);
  const [video, setVideo] = useState<{ file: File; url: string } | null>(null);
  const [failed, setFailed] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const posterRef = useRef<HTMLCanvasElement>(null);

  const { settings } = trip.look;
  const shape = TRIP_SHAPES[settings.shape];
  const stats = useMemo(() => describeStats(trip.route.stats, settings.unit), [trip, settings.unit]);

  useEffect(() => {
    const abort = new AbortController();
    let url = '';
    const poster = posterRef.current?.getContext('2d');
    if (poster) drawTripFrame(poster, trip.route, trip.look, trip.route.duration);

    renderTripVideo({
      width: shape.width,
      height: shape.height,
      duration: trip.route.duration,
      draw: (ctx, t) => drawTripFrame(ctx, trip.route, trip.look, t),
      onProgress: setProgress,
      signal: abort.signal,
    })
      .then((blob) => {
        if (abort.signal.aborted) return;
        if (!blob) return setFailed(true);
        const file = new File([blob], `ghumakkad-trip.${blob.type.split('/')[1]}`, { type: blob.type });
        url = URL.createObjectURL(blob);
        setVideo({ file, url });
      })
      .catch((err) => {
        if (abort.signal.aborted) return;
        console.error(err);
        setFailed(true);
      });

    return () => {
      abort.abort();
      if (url) URL.revokeObjectURL(url);
    };
  }, [trip, shape.width, shape.height]);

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

  const handleShare = async () => {
    if (!video) return;
    if (navigator.canShare?.({ files: [video.file] })) {
      try {
        await navigator.share({ files: [video.file], title: settings.title || 'My trip' });
        setFeedback('Shared your trip.');
      } catch (err) {
        if ((err as Error)?.name !== 'AbortError') setFeedback('Could not share directly. Try Save video.');
      }
    } else {
      download(video.file, video.file.name);
      setFeedback('Saved the video. Open Instagram to post it.');
    }
  };

  const handleSavePicture = () => {
    const canvas = document.createElement('canvas');
    canvas.width = shape.width;
    canvas.height = shape.height;
    drawTripFrame(canvas.getContext('2d')!, trip.route, trip.look, trip.route.duration);
    canvas.toBlob((blob) => {
      if (blob) download(blob, 'ghumakkad-trip.png');
      setFeedback(blob ? 'Saved the picture.' : 'Could not make the picture. Please try again.');
    }, 'image/png');
  };

  const handleCopyCaption = async () => {
    const caption = [
      settings.title.trim(),
      trip.stops.filter(isPlaced).map((s) => s.name).join(' → '),
      stats.map((s) => s.join(' ')).join(', '),
    ]
      .filter(Boolean)
      .join('\n');
    try {
      await navigator.clipboard.writeText(caption);
      setFeedback('Caption copied.');
    } catch {
      setFeedback('Could not copy the caption.');
    }
  };

  const percent = Math.round(progress * 100);
  const media = 'absolute inset-0 w-full h-full';

  return (
    <div
      className="fixed inset-0 z-50 flex flex-col bg-[#140C18]/92 backdrop-blur-md overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-label="Share your trip video"
    >
      <div className="w-full max-w-4xl mx-auto px-4 sm:px-6 py-4 flex items-center justify-between gap-4 shrink-0">
        <div>
          <h2 className="font-display text-lg font-bold text-white">Share your trip</h2>
          <p className="text-xs text-white/65">{shape.label}</p>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close trip video"
          className="w-11 h-11 rounded-xl bg-white/10 hover:bg-white/18 text-white flex items-center justify-center transition-colors cursor-pointer"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      <div className="flex-1 w-full max-w-4xl mx-auto px-4 sm:px-6 pb-8 flex flex-col md:flex-row items-center justify-center gap-6 md:gap-10">
        <div
          className={`relative w-full rounded-[26px] overflow-hidden shadow-2xl shadow-black/55 border border-white/12 shrink-0 ${
            settings.shape === '16:9' ? 'max-w-[460px]' : 'max-w-[330px]'
          }`}
          style={{
            aspectRatio: `${shape.width} / ${shape.height}`,
            // Keeps the buttons on screen on short phones
            width: `min(100%, max(200px, calc((100svh - 330px) * ${shape.width / shape.height})))`,
          }}
        >
          <canvas ref={posterRef} width={shape.width / 2} height={shape.height / 2} className={media} />
          {video && <video src={video.url} className={media} controls autoPlay muted loop playsInline />}
        </div>

        <div className="w-full max-w-[360px] flex flex-col gap-3">
          {!video && !failed && (
            <div role="status">
              <p className="text-sm font-semibold text-white">Making your video… {percent}%</p>
              <p className="text-xs text-white/65 mt-0.5">Keep this page open.</p>
              <div className="mt-3 h-2.5 rounded-full bg-white/15 overflow-hidden">
                <div
                  className="h-full rounded-full transition-all"
                  style={{ width: `${percent}%`, backgroundColor: accentColor }}
                />
              </div>
            </div>
          )}
          {failed && (
            <p role="alert" className="text-sm text-white">
              This browser could not make the video. Try a recent Chrome, Edge or Safari. You can still save the picture.
            </p>
          )}

          {video && (
            <>
              <button
                type="button"
                onClick={handleShare}
                className="w-full h-12 rounded-xl bg-white hover:bg-[#F3F5F2] active:scale-[0.99] text-[#111915] font-semibold text-sm flex items-center justify-center gap-2 transition-all cursor-pointer"
              >
                <Instagram className="w-4 h-4" />
                Share to Instagram
              </button>
              <button
                type="button"
                onClick={() => {
                  download(video.file, video.file.name);
                  setFeedback('Saved the video.');
                }}
                className="w-full h-12 rounded-xl text-white font-semibold text-sm flex items-center justify-center gap-2 transition-all hover:opacity-95 active:scale-[0.99] cursor-pointer"
                style={{ backgroundColor: accentColor }}
              >
                <Download className="w-4 h-4" />
                Save video
              </button>
            </>
          )}

          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={handleSavePicture}
              className="h-11 rounded-xl bg-white/10 hover:bg-white/18 text-white text-xs font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer"
            >
              <ImageIcon className="w-4 h-4" />
              Save picture
            </button>
            <button
              type="button"
              onClick={handleCopyCaption}
              className="h-11 rounded-xl bg-white/10 hover:bg-white/18 text-white text-xs font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer"
            >
              <Copy className="w-4 h-4" />
              Copy caption
            </button>
          </div>

          {feedback && (
            <p role="status" className="text-xs text-[#FCD8A8] flex items-center justify-center gap-1.5 text-center">
              <Check className="w-3.5 h-3.5 shrink-0" />
              <span>{feedback}</span>
            </p>
          )}
        </div>
      </div>
    </div>
  );
};
