/**
 * Phones may wipe what is drawn on a canvas, to free memory or while another app is open. This calls
 * `redraw` when that may have happened. Returns a function that stops it.
 */
export function onWiped(canvas: HTMLCanvasElement, redraw: () => void): () => void {
  const onVisible = () => {
    if (document.visibilityState === 'visible') redraw();
  };
  canvas.addEventListener('contextrestored', redraw);
  canvas.addEventListener('webglcontextrestored', redraw);
  document.addEventListener('visibilitychange', onVisible);
  return () => {
    canvas.removeEventListener('contextrestored', redraw);
    canvas.removeEventListener('webglcontextrestored', redraw);
    document.removeEventListener('visibilitychange', onVisible);
  };
}
