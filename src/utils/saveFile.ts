const agent = navigator.userAgent;
/** iPads say they are Macs, but no Mac has a touch screen. */
export const isApple = /iPhone|iPad|iPod/.test(agent) || (/Macintosh/.test(agent) && navigator.maxTouchPoints > 1);

/** Browsers inside apps like Instagram on Android ignore downloads without saying so. */
export const cannotSave = /Android/.test(agent) && /; wv\)|Instagram|FBAN|FBAV|FB_IAB/.test(agent);

/** The same page in Chrome, for people inside such an app. */
export const chromeLink = () =>
  `intent://${location.host}${location.pathname}#Intent;scheme=https;package=com.android.chrome;end`;

export type SaveResult = 'saved' | 'done' | 'cancelled' | 'tap-again' | 'unsure';

/**
 * Puts a file on this device. iPhones open downloaded files on a page of their own, so they get the
 * system's sheet instead, where "Save Video" or "Save Image" puts it in Photos. That sheet only opens
 * right after a tap: "tap-again" means too much time has passed since the last one.
 */
export async function saveFile(file: File): Promise<SaveResult> {
  if (isApple && navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file] });
      return 'done';
    } catch (err) {
      const name = err instanceof DOMException ? err.name : '';
      // InvalidState: the sheet is already open from a first tap
      if (name === 'AbortError' || name === 'InvalidStateError') return 'cancelled';
      if (name === 'NotAllowedError') return 'tap-again';
      console.warn('Downloading instead:', err);
    }
  }
  const url = URL.createObjectURL(file);
  const a = document.createElement('a');
  a.href = url;
  a.download = file.name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  // Some phones ask first, and need the file to still be there after the answer
  setTimeout(() => URL.revokeObjectURL(url), 120_000);
  return cannotSave ? 'unsure' : 'saved';
}

/** What to tell people after saving. */
export function saveMessage(result: SaveResult, what: 'video' | 'picture'): string | null {
  if (result === 'saved') return `Saved the ${what}.`;
  if (result === 'done') return 'Done.';
  if (result === 'unsure') return `If the ${what} isn’t on your phone, open this page in Chrome.`;
  if (result === 'cancelled') return null;
  return `Your ${what} is ready. Tap Save ${what} again, then choose “Save ${what === 'video' ? 'Video' : 'Image'}”.`;
}
