import type { MapColorKey, MapLayerMode, ProjectedRegion, UserProfile } from '../types/map';
import { getShareCardFill } from './colors';
import { computeVisibleLabels } from './indiaMapData';

export interface ShareCardRenderParams {
  projectedStates: ProjectedRegion[];
  viewBoxWidth: number;
  viewBoxHeight: number;
  layerMode: MapLayerMode;
  mapColor: MapColorKey;
  showNames: boolean;
  visitedStates: Record<string, boolean>;
  districtCountsByState: Record<string, { visited: number; total: number }>;
  visitedStatesCount: number;
  statesCoveredByDistrictsCount: number;
  totalStates: number;
  visitedDistrictsCount: number;
  totalDistricts: number;
  profile: UserProfile;
  datasetYearLabel: string;
}

function escapeXml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function buildMiniMapSvgString(params: ShareCardRenderParams): string {
  const {
    projectedStates,
    viewBoxWidth,
    viewBoxHeight,
    layerMode,
    mapColor,
    showNames,
    visitedStates,
    districtCountsByState,
  } = params;

  const styleById = new Map<string, { fill: string; isDark: boolean }>();
  const pathParts: string[] = [];

  for (const r of projectedStates) {
    const counts = districtCountsByState[r.id] ?? { visited: 0, total: 0 };
    const style = getShareCardFill(
      layerMode,
      Boolean(visitedStates[r.id]),
      counts.visited,
      counts.total,
      mapColor
    );
    styleById.set(r.id, style);
    pathParts.push(
      `<path d="${r.pathD}" fill="${style.fill}" stroke="rgba(255,255,255,0.22)" stroke-width="0.95" stroke-linejoin="round" stroke-linecap="round" />`
    );
  }

  const labelParts: string[] = [];
  if (showNames) {
    const labels = computeVisibleLabels(projectedStates, { zoom: 1, mode: 'share-card' });
    for (const lbl of labels) {
      const style = styleById.get(lbl.id);
      const textFill = style?.isDark ? 'rgba(255,255,255,0.92)' : '#1E1418';
      const lineHeight = lbl.fontSize * 1.16;
      const startY = lbl.y - ((lbl.lines.length - 1) * lineHeight) / 2;
      const tspans = lbl.lines
        .map(
          (line, idx) =>
            `<tspan x="${lbl.x.toFixed(2)}" dy="${idx === 0 ? 0 : lineHeight.toFixed(2)}">${escapeXml(line)}</tspan>`
        )
        .join('');
      labelParts.push(
        `<text x="${lbl.x.toFixed(2)}" y="${startY.toFixed(2)}" text-anchor="middle" dominant-baseline="central" fill="${textFill}" font-size="${lbl.fontSize.toFixed(2)}" font-weight="${lbl.isCode ? 700 : 600}" font-family="Plus Jakarta Sans, system-ui, sans-serif">${tspans}</text>`
      );
    }
  }

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${viewBoxWidth * 2}" height="${viewBoxHeight * 2}" viewBox="0 0 ${viewBoxWidth} ${viewBoxHeight}">${pathParts.join('')}${labelParts.join('')}</svg>`;
}

/**
 * Renders a crisp 1080×1920 (9:16) Instagram Story PNG Blob.
 * Strictly synchronous with the active layer:
 * - By state: shows ONLY states (never mixes in district counts).
 * - By district: shows districts AND the synced state count (states with >= 1 visited district).
 */
export async function renderShareCardToBlob(params: ShareCardRenderParams): Promise<Blob> {
  if (document.fonts?.ready) {
    await document.fonts.ready;
  }

  const W = 1080;
  const H = 1920;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D context unavailable');

  // 1. Deep velvety plum-to-terracotta sunset gradient
  const grad = ctx.createLinearGradient(0, 0, W * 0.2, H);
  grad.addColorStop(0, '#2A1235');
  grad.addColorStop(0.38, '#411A34');
  grad.addColorStop(0.72, '#6E2B2F');
  grad.addColorStop(1, '#99432B');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, W, H);

  const glow = ctx.createRadialGradient(W * 0.5, H * 0.42, 80, W * 0.5, H * 0.42, 620);
  glow.addColorStop(0, 'rgba(242, 128, 56, 0.12)');
  glow.addColorStop(1, 'rgba(242, 128, 56, 0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, W, H);

  const currentYear = new Date().getFullYear();

  // 2. Top-left editorial header
  ctx.textAlign = 'left';
  ctx.fillStyle = '#FFFFFF';
  ctx.font = '800 84px "Bricolage Grotesque", system-ui, sans-serif';
  ctx.fillText('Ghumakkad', 72, 146);

  ctx.fillStyle = 'rgba(232, 224, 240, 0.78)';
  ctx.font = '500 40px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText(`My India · ${currentYear}`, 76, 212);

  // 3. Crisp India SVG Map centered in frame
  const svgString = buildMiniMapSvgString(params);
  const svgBlob = new Blob([svgString], { type: 'image/svg+xml;charset=utf-8' });
  const svgUrl = URL.createObjectURL(svgBlob);

  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = () => reject(new Error('Failed to rasterize SVG map'));
      image.src = svgUrl;
    });

    const targetW = 790;
    const targetH = (targetW * params.viewBoxHeight) / params.viewBoxWidth;
    const mapX = (W - targetW) / 2;
    const mapY = 265;
    ctx.drawImage(img, mapX, mapY, targetW, targetH);
  } finally {
    URL.revokeObjectURL(svgUrl);
  }

  // 4. Hero percentage matching active mode
  const statePct =
    params.totalStates > 0
      ? Math.round((params.visitedStatesCount / params.totalStates) * 100)
      : 0;
  const districtPct =
    params.totalDistricts > 0
      ? Math.round((params.visitedDistrictsCount / params.totalDistricts) * 100)
      : 0;

  const heroPct = params.layerMode === 'state' ? statePct : districtPct;

  ctx.textAlign = 'center';
  ctx.fillStyle = '#FCD8A8';
  ctx.font = '800 176px "Bricolage Grotesque", system-ui, sans-serif';
  ctx.fillText(`${heroPct}%`, W / 2, 1348);

  ctx.fillStyle = 'rgba(255, 244, 232, 0.90)';
  ctx.font = '500 44px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText(
    params.layerMode === 'state'
      ? "of India's states & UTs visited"
      : "of India's districts visited",
    W / 2,
    1424
  );

  // 5. Hairline horizontal divider
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.22)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(64, 1510);
  ctx.lineTo(W - 64, 1510);
  ctx.stroke();

  // 6. Mode-synchronous 2-column stats row
  const statCols =
    params.layerMode === 'state'
      ? [
          { value: String(params.visitedStatesCount), label: 'Visited' },
          {
            value: String(Math.max(0, params.totalStates - params.visitedStatesCount)),
            label: 'Remaining',
          },
        ]
      : [
          { value: String(params.statesCoveredByDistrictsCount), label: 'States' },
          { value: String(params.visitedDistrictsCount), label: 'Districts' },
        ];

  const colCenters = [W * 0.31, W * 0.69];
  statCols.forEach((col, i) => {
    ctx.textAlign = 'center';
    ctx.fillStyle = '#FFFFFF';
    ctx.font = '800 76px "Bricolage Grotesque", system-ui, sans-serif';
    ctx.fillText(col.value, colCenters[i], 1634);

    ctx.fillStyle = 'rgba(255, 235, 222, 0.74)';
    ctx.font = '500 34px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.fillText(col.label, colCenters[i], 1692);
  });

  // 7. Footer: Display Name · ghumakkad.app
  const cleanName = params.profile.name.trim() || 'Traveller';
  ctx.textAlign = 'center';
  ctx.fillStyle = 'rgba(255, 232, 218, 0.78)';
  ctx.font = '500 36px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText(`${cleanName} · ghumakkad.app`, W / 2, 1824);

  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error('Could not export share card image'));
    }, 'image/png');
  });
}
