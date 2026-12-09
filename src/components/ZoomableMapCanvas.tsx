import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Minus, Plus, RotateCcw } from 'lucide-react';
import type { ProjectedRegion } from '../types/map';
import { MAP_COLORS } from '../utils/colors';
import { computeCallouts, computeVisibleLabels } from '../utils/indiaMapData';

export interface RegionStyleInfo {
  fill: string;
  isDark: boolean;
}

interface ZoomableMapCanvasProps {
  regions: ProjectedRegion[];
  viewBoxWidth: number;
  viewBoxHeight: number;
  mode: 'national' | 'state-detail';
  showNames: boolean;
  selectedId: string | null;
  highlightedId?: string | null;
  notedIds?: Record<string, boolean>;
  selectedBorderColor?: string;
  getRegionStyle: (region: ProjectedRegion) => RegionStyleInfo;
  onRegionTap: (region: ProjectedRegion) => void;
  onBackgroundTap?: () => void;
  ariaLabel: string;
  className?: string;
}

interface TransformState {
  scale: number;
  tx: number;
  ty: number;
}

const MIN_SCALE = 1;
const MAX_SCALE = 7;
/** Invisible tap radius around tiny places, in screen-scale SVG units (≈ 22-unit circle). */
const TINY_TAP_RADIUS = 11;
/** Labels re-lay only after zooming pauses this long, so pinches and wheel zooms stay smooth. */
const LABEL_RELAYOUT_DELAY_MS = 140;
/** Resolution of the land mask used for callout placement (pixels per SVG unit). */
const LAND_MASK_SCALE = 2;

export const ZoomableMapCanvas: React.FC<ZoomableMapCanvasProps> = ({
  regions,
  viewBoxWidth,
  viewBoxHeight,
  mode,
  showNames,
  selectedId,
  highlightedId = null,
  notedIds,
  selectedBorderColor = MAP_COLORS.strokeSelected,
  getRegionStyle,
  onRegionTap,
  onBackgroundTap,
  ariaLabel,
  className = '',
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [transform, setTransform] = useState<TransformState>({ scale: 1, tx: 0, ty: 0 });
  const [hoveredId, setHoveredId] = useState<string | null>(null);

  // Reset zoom cleanly when switching between national map and state maps
  const regionSignature = useMemo(
    () => (regions.length > 0 ? `${regions.length}:${regions[0].id}` : 'empty'),
    [regions]
  );
  useEffect(() => {
    setTransform({ scale: 1, tx: 0, ty: 0 });
    setHoveredId(null);
  }, [regionSignature]);

  const pointersRef = useRef<Map<number, { x: number; y: number }>>(new Map());
  const gestureRef = useRef<{
    startScale: number;
    startTx: number;
    startTy: number;
    startMidSvg: { x: number; y: number };
    startDist: number;
    downClient: { x: number; y: number };
    downRegionId: string | null;
    pointerType: string;
    moved: boolean;
    wasPinch: boolean;
  } | null>(null);

  const clampTransform = useCallback(
    (scale: number, tx: number, ty: number): TransformState => {
      const clampedScale = Math.max(MIN_SCALE, Math.min(MAX_SCALE, scale));
      if (clampedScale <= 1.001) {
        return { scale: 1, tx: 0, ty: 0 };
      }
      const maxPanX = viewBoxWidth * (clampedScale - 1) + viewBoxWidth * 0.18;
      const minPanX = -maxPanX;
      const maxPanY = viewBoxHeight * (clampedScale - 1) + viewBoxHeight * 0.18;
      const minPanY = -maxPanY;
      return {
        scale: clampedScale,
        tx: Math.max(minPanX, Math.min(viewBoxWidth * 0.18, tx)),
        ty: Math.max(minPanY, Math.min(viewBoxHeight * 0.18, ty)),
      };
    },
    [viewBoxWidth, viewBoxHeight]
  );

  const clientToSvgPoint = useCallback(
    (clientX: number, clientY: number): { x: number; y: number } => {
      const svg = svgRef.current;
      if (!svg) return { x: viewBoxWidth / 2, y: viewBoxHeight / 2 };
      const rect = svg.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) {
        return { x: viewBoxWidth / 2, y: viewBoxHeight / 2 };
      }
      const scaleX = rect.width / viewBoxWidth;
      const scaleY = rect.height / viewBoxHeight;
      const fitScale = Math.min(scaleX, scaleY);
      const renderedW = viewBoxWidth * fitScale;
      const renderedH = viewBoxHeight * fitScale;
      const offsetX = (rect.width - renderedW) / 2;
      const offsetY = (rect.height - renderedH) / 2;
      return {
        x: (clientX - rect.left - offsetX) / fitScale,
        y: (clientY - rect.top - offsetY) / fitScale,
      };
    },
    [viewBoxWidth, viewBoxHeight]
  );

  const zoomAtSvgPoint = useCallback(
    (nextScale: number, anchorX: number, anchorY: number) => {
      setTransform((prev) => {
        const clampedNext = Math.max(MIN_SCALE, Math.min(MAX_SCALE, nextScale));
        if (clampedNext <= 1.001) {
          return { scale: 1, tx: 0, ty: 0 };
        }
        const ratio = clampedNext / prev.scale;
        const nextTx = anchorX - (anchorX - prev.tx) * ratio;
        const nextTy = anchorY - (anchorY - prev.ty) * ratio;
        return clampTransform(clampedNext, nextTx, nextTy);
      });
    },
    [clampTransform]
  );

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const handleWheel = (e: WheelEvent) => {
      e.preventDefault();
      const pt = clientToSvgPoint(e.clientX, e.clientY);
      const factor = e.deltaY < 0 ? 1.18 : 1 / 1.18;
      setTransform((prev) => {
        const nextScale = Math.max(MIN_SCALE, Math.min(MAX_SCALE, prev.scale * factor));
        if (nextScale <= 1.001) return { scale: 1, tx: 0, ty: 0 };
        const ratio = nextScale / prev.scale;
        const nextTx = pt.x - (pt.x - prev.tx) * ratio;
        const nextTy = pt.y - (pt.y - prev.ty) * ratio;
        return clampTransform(nextScale, nextTx, nextTy);
      });
    };
    el.addEventListener('wheel', handleWheel, { passive: false });
    return () => el.removeEventListener('wheel', handleWheel);
  }, [clientToSvgPoint, clampTransform]);

  const handlePointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    // Capture the tapped region on pointerDown BEFORE setPointerCapture retargets events to <svg>
    const initialTarget = e.target as Element | null;
    const downRegionId = initialTarget?.getAttribute('data-region-id') ?? null;

    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore synthetic capture failures
    }
    pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });

    const pts = Array.from(pointersRef.current.values());
    if (pts.length === 1) {
      const svgPt = clientToSvgPoint(pts[0].x, pts[0].y);
      gestureRef.current = {
        startScale: transform.scale,
        startTx: transform.tx,
        startTy: transform.ty,
        startMidSvg: svgPt,
        startDist: 0,
        downClient: { x: pts[0].x, y: pts[0].y },
        downRegionId,
        pointerType: e.pointerType,
        moved: false,
        wasPinch: false,
      };
    } else if (pts.length === 2) {
      const midX = (pts[0].x + pts[1].x) / 2;
      const midY = (pts[0].y + pts[1].y) / 2;
      const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
      const svgMid = clientToSvgPoint(midX, midY);
      gestureRef.current = {
        startScale: transform.scale,
        startTx: transform.tx,
        startTy: transform.ty,
        startMidSvg: svgMid,
        startDist: Math.max(10, dist),
        downClient: { x: midX, y: midY },
        downRegionId: null,
        pointerType: e.pointerType,
        moved: true,
        wasPinch: true,
      };
    }
  };

  const handlePointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!pointersRef.current.has(e.pointerId)) return;
    pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const g = gestureRef.current;
    if (!g) return;

    const pts = Array.from(pointersRef.current.values());
    const tapSlop = g.pointerType === 'touch' ? 12 : 6;

    if (pts.length === 1 && !g.wasPinch) {
      const moveDist = Math.hypot(pts[0].x - g.downClient.x, pts[0].y - g.downClient.y);
      if (moveDist > tapSlop) {
        g.moved = true;
      }
      if (g.moved && transform.scale > 1.001) {
        const curSvg = clientToSvgPoint(pts[0].x, pts[0].y);
        const dx = curSvg.x - g.startMidSvg.x;
        const dy = curSvg.y - g.startMidSvg.y;
        setTransform(clampTransform(g.startScale, g.startTx + dx, g.startTy + dy));
      }
    } else if (pts.length >= 2) {
      g.moved = true;
      g.wasPinch = true;
      const midX = (pts[0].x + pts[1].x) / 2;
      const midY = (pts[0].y + pts[1].y) / 2;
      const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
      const curSvgMid = clientToSvgPoint(midX, midY);

      const scaleFactor = dist / Math.max(10, g.startDist);
      const nextScale = Math.max(MIN_SCALE, Math.min(MAX_SCALE, g.startScale * scaleFactor));
      const ratio = nextScale / g.startScale;

      const nextTx = curSvgMid.x - (g.startMidSvg.x - g.startTx) * ratio;
      const nextTy = curSvgMid.y - (g.startMidSvg.y - g.startTy) * ratio;
      setTransform(clampTransform(nextScale, nextTx, nextTy));
    }
  };

  const handlePointerUp = (e: React.PointerEvent<SVGSVGElement>) => {
    const g = gestureRef.current;
    pointersRef.current.delete(e.pointerId);

    if (pointersRef.current.size === 0) {
      if (g && !g.moved && !g.wasPinch) {
        // Use downRegionId captured before pointerCapture (reliable on mobile touch!)
        const target = e.target as Element | null;
        const regionId = g.downRegionId ?? target?.getAttribute('data-region-id') ?? null;
        if (regionId) {
          const found = regions.find((r) => r.id === regionId);
          if (found) {
            onRegionTap(found);
          }
        } else if (onBackgroundTap) {
          onBackgroundTap();
        }
      }
      gestureRef.current = null;
    } else if (pointersRef.current.size === 1) {
      const remaining = Array.from(pointersRef.current.values())[0];
      const svgPt = clientToSvgPoint(remaining.x, remaining.y);
      gestureRef.current = {
        startScale: transform.scale,
        startTx: transform.tx,
        startTy: transform.ty,
        startMidSvg: svgPt,
        startDist: 0,
        downClient: { x: remaining.x, y: remaining.y },
        downRegionId: null,
        pointerType: e.pointerType,
        moved: true,
        wasPinch: false,
      };
    }
  };

  const handleZoomStep = (direction: 'in' | 'out') => {
    const nextScale = direction === 'in' ? transform.scale * 1.45 : transform.scale / 1.45;
    zoomAtSvgPoint(nextScale, viewBoxWidth / 2, viewBoxHeight / 2);
  };

  const handleResetZoom = () => {
    setTransform({ scale: 1, tx: 0, ty: 0 });
  };

  // Label layout follows the zoom only once zooming pauses. During a pinch or wheel zoom the
  // existing labels simply scale with the map; re-laying them on every step caused visible lag.
  const zoomBucket = Math.round(transform.scale * 8) / 8;
  const [labelZoomBucket, setLabelZoomBucket] = useState(zoomBucket);
  useEffect(() => {
    if (zoomBucket === labelZoomBucket) return;
    const t = window.setTimeout(() => setLabelZoomBucket(zoomBucket), LABEL_RELAYOUT_DELAY_MS);
    return () => window.clearTimeout(t);
  }, [zoomBucket, labelZoomBucket]);
  // A different map (e.g. opening a state) starts at 1× immediately
  useEffect(() => {
    setLabelZoomBucket(1);
  }, [regionSignature]);

  // Hit-testing for label placement on the national map (rotated names and callouts).
  // These run thousands of times per layout, so each region is drawn once into a small mask in its
  // own colour and lookups read a pixel, instead of tracing outlines per point.
  const hitTest = useMemo(() => {
    if (mode !== 'national' || typeof document === 'undefined' || typeof Path2D === 'undefined') {
      return null;
    }
    const w = Math.ceil(viewBoxWidth * LAND_MASK_SCALE);
    const h = Math.ceil(viewBoxHeight * LAND_MASK_SCALE);
    const mask = document.createElement('canvas');
    mask.width = w;
    mask.height = h;
    const mctx = mask.getContext('2d', { willReadFrequently: true });
    if (!mctx) return null;
    mctx.scale(LAND_MASK_SCALE, LAND_MASK_SCALE);
    const codeById = new Map<string, number>();
    regions.forEach((r, i) => {
      if (!r.pathD) return;
      const code = i + 1; // 0 = sea
      codeById.set(r.id, code);
      mctx.fillStyle = `rgb(${code & 255}, ${(code >> 8) & 255}, 0)`;
      mctx.fill(new Path2D(r.pathD));
    });
    const px = mctx.getImageData(0, 0, w, h).data;
    const offset = (x: number, y: number) => {
      const ix = Math.round(x * LAND_MASK_SCALE);
      const iy = Math.round(y * LAND_MASK_SCALE);
      return ix < 0 || iy < 0 || ix >= w || iy >= h ? -1 : (iy * w + ix) * 4;
    };
    return {
      // Anti-aliased edge pixels never match exactly, so labels keep a hair's margin from borders
      inRegion: (id: string, x: number, y: number) => {
        const code = codeById.get(id);
        const o = offset(x, y);
        return (
          code !== undefined &&
          o >= 0 &&
          px[o + 3] === 255 &&
          px[o] === (code & 255) &&
          px[o + 1] === ((code >> 8) & 255)
        );
      },
      onLand: (x: number, y: number) => {
        const o = offset(x, y);
        return o >= 0 && px[o + 3] > 0;
      },
    };
  }, [regions, mode, viewBoxWidth, viewBoxHeight]);

  // Where the zoom buttons sit, in SVG units at 1×, so callout names are never hidden under them
  const [controlsArea, setControlsArea] = useState<
    { minX: number; maxX: number; minY: number; maxY: number } | null
  >(null);
  useEffect(() => {
    const el = containerRef.current;
    if (!el || mode !== 'national' || typeof ResizeObserver === 'undefined') return;
    const update = () => {
      const { width, height } = el.getBoundingClientRect();
      if (width <= 0 || height <= 0) return;
      const fit = Math.min(width / viewBoxWidth, height / viewBoxHeight);
      const offX = (width - viewBoxWidth * fit) / 2;
      const offY = (height - viewBoxHeight * fit) / 2;
      // Zoom buttons: 40px wide, 80px tall, 12px from the right and bottom edges, plus breathing room
      const toSvg = (px: number, off: number) => Math.round(((px - off) / fit) * 2) / 2;
      setControlsArea({
        minX: toSvg(width - 12 - 40 - 8, offX),
        maxX: toSvg(width, offX),
        minY: toSvg(height - 12 - 80 - 8, offY),
        maxY: toSvg(height, offY),
      });
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, [mode, viewBoxWidth, viewBoxHeight]);

  const allLabels = useMemo(
    () =>
      computeVisibleLabels(regions, {
        zoom: labelZoomBucket,
        mode,
        isPointInRegion: hitTest?.inRegion,
      }),
    [regions, labelZoomBucket, mode, hitTest]
  );
  const visibleLabels = showNames ? allLabels : [];

  // National map: every place too small for an in-shape label gets a dot + line + name outside.
  // Computed even with names hidden, so tiny places keep their enlarged tap area.
  const callouts = useMemo(() => {
    if (mode !== 'national' || !hitTest) return [];
    return computeCallouts(regions, allLabels, {
      zoom: labelZoomBucket,
      viewBoxWidth,
      viewBoxHeight,
      isPointOnLand: hitTest.onLand,
      // At 1× the map doesn't move, so the buttons always cover the same spot
      avoid: labelZoomBucket === 1 && controlsArea ? [controlsArea] : undefined,
    });
  }, [mode, hitTest, regions, allLabels, labelZoomBucket, viewBoxWidth, viewBoxHeight, controlsArea]);

  const regionStyleMap = useMemo(() => {
    const map = new Map<string, RegionStyleInfo>();
    for (const r of regions) {
      map.set(r.id, getRegionStyle(r));
    }
    return map;
  }, [regions, getRegionStyle]);

  const selectedRegion = useMemo(
    () => (selectedId ? regions.find((r) => r.id === selectedId) ?? null : null),
    [regions, selectedId]
  );

  const highlightedRegion = useMemo(
    () =>
      highlightedId && highlightedId !== selectedId
        ? regions.find((r) => r.id === highlightedId) ?? null
        : null,
    [regions, highlightedId, selectedId]
  );

  const baseStroke = mode === 'national' ? 0.9 : 1.05;
  const dynamicStroke = baseStroke / Math.pow(transform.scale, 0.72);
  const selectedStroke = (mode === 'national' ? 2.1 : 2.3) / Math.pow(transform.scale, 0.72);

  return (
    <div
      ref={containerRef}
      className={`relative w-full h-full overflow-hidden select-none touch-none ${className}`}
    >
      <svg
        ref={svgRef}
        viewBox={`0 0 ${viewBoxWidth} ${viewBoxHeight}`}
        preserveAspectRatio="xMidYMid meet"
        role="img"
        aria-label={ariaLabel}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        className={`map-svg w-full h-full block ${
          transform.scale > 1.01 ? 'cursor-grab active:cursor-grabbing' : 'cursor-pointer'
        }`}
      >
        <g transform={`translate(${transform.tx}, ${transform.ty}) scale(${transform.scale})`}>
          {/* Base polygon layer */}
          {regions.map((region) => {
            const style = regionStyleMap.get(region.id) ?? {
              fill: MAP_COLORS.unvisitedFill,
              isDark: false,
            };
            const isHovered = hoveredId === region.id;
            const isSelected = selectedId === region.id;

            return (
              <path
                key={region.id}
                data-region-id={region.id}
                d={region.pathD}
                fill={style.fill}
                fillOpacity={isHovered && !isSelected ? 0.86 : 1}
                stroke={MAP_COLORS.strokeLight}
                strokeWidth={dynamicStroke}
                strokeLinejoin="round"
                strokeLinecap="round"
                onPointerEnter={(ev) => {
                  if (ev.pointerType === 'mouse') setHoveredId(region.id);
                }}
                onPointerLeave={() =>
                  setHoveredId((curr) => (curr === region.id ? null : curr))
                }
                className="transition-[fill,fill-opacity] duration-150"
              />
            );
          })}

          {/* Subtle warm memory pin indicator for districts/states that have saved notes */}
          {notedIds &&
            regions.map((region) => {
              if (!notedIds[region.id] || region.anchor.maxRadius < 3) return null;
              const style = regionStyleMap.get(region.id);
              const dotR = Math.max(2.2, Math.min(3.4, 3.0 / Math.pow(transform.scale, 0.7)));
              const offsetY = showNames ? -Math.min(region.anchor.maxRadius * 0.45, 9 / transform.scale) : 0;
              return (
                <circle
                  key={`note-${region.id}`}
                  cx={region.anchor.x}
                  cy={region.anchor.y + offsetY}
                  r={dotR}
                  fill="#F59E0B"
                  stroke={style?.isDark ? '#0B3D24' : '#FFFFFF'}
                  strokeWidth={dotR * 0.45}
                  pointerEvents="none"
                />
              );
            })}

          {/* Highlighted overlay border */}
          {highlightedRegion && (
            <path
              d={highlightedRegion.pathD}
              fill="none"
              stroke={selectedBorderColor}
              strokeWidth={selectedStroke * 0.9}
              strokeLinejoin="round"
              strokeLinecap="round"
              pointerEvents="none"
            />
          )}

          {/* Active/selected region border */}
          {selectedRegion && (
            <path
              d={selectedRegion.pathD}
              fill="none"
              stroke={selectedBorderColor}
              strokeWidth={selectedStroke}
              strokeLinejoin="round"
              strokeLinecap="round"
              pointerEvents="none"
            />
          )}

          {/* In-polygon labels anchored at Pole of Inaccessibility (polylabel) */}
          {showNames && (
            <g pointerEvents="none">
              {visibleLabels.map((lbl) => {
                const style = regionStyleMap.get(lbl.id);
                const isDark = style?.isDark ?? false;
                const fill = isDark ? MAP_COLORS.labelLight : MAP_COLORS.labelDark;
                const lineHeight = lbl.fontSize * 1.16;
                const startY = lbl.y - ((lbl.lines.length - 1) * lineHeight) / 2;

                return (
                  <text
                    key={lbl.id}
                    data-label-id={lbl.id}
                    transform={lbl.rotated ? `rotate(-90 ${lbl.x} ${lbl.y})` : undefined}
                    x={lbl.x}
                    y={startY}
                    textAnchor="middle"
                    dominantBaseline="central"
                    fill={fill}
                    fontSize={lbl.fontSize}
                    fontWeight={lbl.isCode ? 700 : 600}
                    letterSpacing={lbl.isCode ? '0.03em' : lbl.rotated ? '0.02em' : '-0.01em'}
                    style={{
                      fontFamily: '"Plus Jakarta Sans", system-ui, sans-serif',
                    }}
                  >
                    {lbl.lines.map((line, idx) => (
                      <tspan key={idx} x={lbl.x} dy={idx === 0 ? 0 : lineHeight}>
                        {line}
                      </tspan>
                    ))}
                  </text>
                );
              })}
            </g>
          )}

          {/* Callouts for places too small to hold a name: dot, leader line and name outside */}
          {showNames && callouts.length > 0 && (
            <g pointerEvents="none">
              {callouts.map((c) => (
                <g key={`callout-${c.id}`} data-callout-id={c.id}>
                  <line
                    x1={c.targetX}
                    y1={c.targetY}
                    x2={c.textAnchor === 'start' ? c.labelX - 1.5 / labelZoomBucket : c.labelX + 1.5 / labelZoomBucket}
                    y2={c.labelY}
                    stroke="#55605A"
                    strokeWidth={0.7 / labelZoomBucket}
                  />
                  <circle
                    cx={c.targetX}
                    cy={c.targetY}
                    r={2 / labelZoomBucket}
                    fill={MAP_COLORS.labelDark}
                    stroke="#FFFFFF"
                    strokeWidth={0.8 / labelZoomBucket}
                  />
                  <text
                    x={c.labelX}
                    y={c.labelY}
                    textAnchor={c.textAnchor}
                    dominantBaseline="central"
                    fontSize={c.fontSize}
                    fontWeight={600}
                    fill={MAP_COLORS.labelDark}
                    stroke="#FFFFFF"
                    strokeWidth={2.4 / labelZoomBucket}
                    paintOrder="stroke"
                    strokeLinejoin="round"
                    style={{ fontFamily: '"Plus Jakarta Sans", system-ui, sans-serif' }}
                  >
                    {c.text}
                  </text>
                </g>
              ))}
            </g>
          )}

          {/* Enlarged invisible tap areas: the dot, its surroundings and the callout name all toggle the place */}
          {callouts.length > 0 && (
            <g>
              {callouts.map((c) => (
                <circle
                  key={`tap-${c.id}`}
                  data-region-id={c.id}
                  cx={c.targetX}
                  cy={c.targetY}
                  r={TINY_TAP_RADIUS / labelZoomBucket}
                  fill="transparent"
                />
              ))}
              {showNames &&
                callouts.map((c) => (
                  <rect
                    key={`tap-label-${c.id}`}
                    data-region-id={c.id}
                    x={c.hitBox.x}
                    y={c.hitBox.y}
                    width={c.hitBox.width}
                    height={c.hitBox.height}
                    fill="transparent"
                  />
                ))}
            </g>
          )}
        </g>
      </svg>

      {/* Subtle floating zoom controls */}
      <div className="absolute right-3 bottom-3 flex flex-col gap-1.5 z-10">
        {transform.scale > 1.05 && (
          <button
            type="button"
            onClick={handleResetZoom}
            aria-label="Reset map zoom"
            title="Reset zoom"
            className="w-10 h-10 rounded-xl bg-white/95 backdrop-blur-sm border border-[#DDE3DC] text-[#111915] hover:bg-[#F1F4F0] active:scale-95 transition-all flex items-center justify-center shadow-sm cursor-pointer"
          >
            <RotateCcw className="w-4 h-4" />
          </button>
        )}
        <div className="flex flex-col rounded-xl bg-white/95 backdrop-blur-sm border border-[#DDE3DC] shadow-sm overflow-hidden">
          <button
            type="button"
            onClick={() => handleZoomStep('in')}
            disabled={transform.scale >= MAX_SCALE - 0.05}
            aria-label="Zoom in"
            title="Zoom in"
            className="w-10 h-10 text-[#111915] hover:bg-[#F1F4F0] disabled:opacity-35 active:bg-[#E7ECE6] transition-colors flex items-center justify-center cursor-pointer border-b border-[#E6EBE5]"
          >
            <Plus className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => handleZoomStep('out')}
            disabled={transform.scale <= MIN_SCALE + 0.01}
            aria-label="Zoom out"
            title="Zoom out"
            className="w-10 h-10 text-[#111915] hover:bg-[#F1F4F0] disabled:opacity-35 active:bg-[#E7ECE6] transition-colors flex items-center justify-center cursor-pointer"
          >
            <Minus className="w-4 h-4" />
          </button>
        </div>
      </div>

      {transform.scale > 1.05 && (
        <div className="pointer-events-none absolute top-3 right-3 px-2.5 py-1 rounded-lg bg-white/85 backdrop-blur-sm border border-[#E2E6E1] text-[11px] font-mono tabular-nums text-[#525E57]">
          {transform.scale.toFixed(1)}×
        </div>
      )}
    </div>
  );
};
