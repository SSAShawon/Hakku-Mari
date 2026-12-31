import React, { useEffect, useRef, useState } from 'react';
import { LocateFixed, ZoomIn, ZoomOut } from 'lucide-react';
import type { GardenState, PlacedObject, PlantedCrop, SeasonType } from '../../types/universe';
import type { DreamscapePeriod } from '../../services/dreamscapeTime';
import { GARDEN_CATALOG_MAP } from '../../services/gardenCatalog';
import { hasCollision, isFootprintUnlocked, isoToTile, tileToIso } from '../../services/gardenEngine';
import { preloadStarterGardenBundle } from '../../services/gardenAssets';
import { paintGardenScene } from './gardenPainter';

export type SelectedEntity =
  | { kind: 'crop'; crop: PlantedCrop }
  | { kind: 'object'; obj: PlacedObject }
  | null;

export function GardenCanvas({
  garden,
  season,
  period,
  placementItemId,
  movingObject,
  selectedId,
  reducedMotion,
  onSelectEntity,
  onPlaceAtTile,
}: {
  garden: GardenState;
  season: SeasonType;
  period: DreamscapePeriod;
  placementItemId: string | null;
  movingObject: PlacedObject | null;
  selectedId: string | null;
  reducedMotion: boolean;
  onSelectEntity: (entity: SelectedEntity) => void;
  onPlaceAtTile: (tileX: number, tileY: number) => void;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [size, setSize] = useState({ width: 920, height: 560 });
  const [assetTick, setAssetTick] = useState(0);

  const getDefaultZoom = (w: number, h: number) => {
    // Starter Meadow spans ~880px wide x ~460px tall at zoom=1; fit comfortably with breathing room
    const fitW = (w - 48) / 960;
    const fitH = (h - 64) / 540;
    return Math.max(0.6, Math.min(1.05, Number(Math.min(fitW, fitH).toFixed(2))));
  };

  // Center initially on Starter Meadow (15.5, 15.0)
  const initialCenter = tileToIso(15.5, 15.0);
  const [cam, setCam] = useState({ x: -initialCenter.x * 0.82, y: -initialCenter.y * 0.82, zoom: 0.82 });
  const initializedFitRef = useRef(false);
  const [hoveredTile, setHoveredTile] = useState<{ tileX: number; tileY: number } | null>(null);
  const dragRef = useRef<{ active: boolean; moved: boolean; startX: number; startY: number; camX: number; camY: number }>({
    active: false,
    moved: false,
    startX: 0,
    startY: 0,
    camX: 0,
    camY: 0,
  });

  useEffect(() => {
    preloadStarterGardenBundle(() => setAssetTick((t) => t + 1));
  }, []);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const update = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        const w = Math.round(rect.width);
        const h = Math.round(rect.height);
        setSize({ width: w, height: h });
        if (!initializedFitRef.current) {
          initializedFitRef.current = true;
          const z = getDefaultZoom(w, h);
          const c = tileToIso(15.5, 15.0);
          setCam({ x: -c.x * z, y: -c.y * z, zoom: z });
        }
      }
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Compute placement ghost validity
  const activeGhostDef = placementItemId ? GARDEN_CATALOG_MAP.get(placementItemId) : undefined;
  const ghostWidth = movingObject?.width ?? activeGhostDef?.width ?? 1;
  const ghostHeight = movingObject?.height ?? activeGhostDef?.height ?? 1;
  const hasGhost = Boolean(placementItemId || movingObject);
  const ghostValid =
    hasGhost && hoveredTile
      ? isFootprintUnlocked(
          { originX: hoveredTile.tileX, originY: hoveredTile.tileY, width: ghostWidth, height: ghostHeight },
          garden.unlockedRegions
        ) &&
        (placementItemId === 'dec-path' ||
          movingObject?.itemId === 'dec-path' ||
          !hasCollision(
            garden,
            { originX: hoveredTile.tileX, originY: hoveredTile.tileY, width: ghostWidth, height: ghostHeight },
            movingObject?.id
          ))
      : false;

  // Main render loop (lightweight; pauses animation ticks when reducedMotion is active)
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(size.width * dpr);
    canvas.height = Math.round(size.height * dpr);
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let rafId = 0;
    const draw = (now: number) => {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      paintGardenScene({
        ctx,
        width: size.width,
        height: size.height,
        garden,
        season,
        period,
        cameraX: cam.x,
        cameraY: cam.y,
        zoom: cam.zoom,
        timeSec: now / 1000,
        nowMs: Date.now(),
        hoveredTile,
        placementGhost: hasGhost
          ? { itemId: placementItemId ?? movingObject?.itemId ?? '', width: ghostWidth, height: ghostHeight, valid: ghostValid }
          : null,
        selectedId,
        reducedMotion,
      });
      if (!reducedMotion) {
        rafId = window.requestAnimationFrame(draw);
      }
    };
    draw(performance.now());
    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, [
    size,
    garden,
    season,
    period,
    cam,
    hoveredTile,
    hasGhost,
    placementItemId,
    movingObject,
    ghostWidth,
    ghostHeight,
    ghostValid,
    selectedId,
    reducedMotion,
    assetTick,
  ]);

  const pointerToTile = (clientX: number, clientY: number) => {
    const rect = canvasRef.current?.getBoundingClientRect();
    if (!rect) return null;
    const sx = clientX - rect.left;
    const sy = clientY - rect.top;
    const wx = (sx - size.width / 2 - cam.x) / cam.zoom;
    const wy = (sy - size.height / 2 - cam.y) / cam.zoom;
    return isoToTile(wx, wy);
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    dragRef.current = {
      active: true,
      moved: false,
      startX: e.clientX,
      startY: e.clientY,
      camX: cam.x,
      camY: cam.y,
    };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const tile = pointerToTile(e.clientX, e.clientY);
    setHoveredTile(tile);
    if (!dragRef.current.active) return;
    const dx = e.clientX - dragRef.current.startX;
    const dy = e.clientY - dragRef.current.startY;
    if (Math.hypot(dx, dy) > 5) dragRef.current.moved = true;
    setCam((prev) => ({
      ...prev,
      x: dragRef.current.camX + dx,
      y: dragRef.current.camY + dy,
    }));
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const wasMoved = dragRef.current.moved;
    dragRef.current.active = false;
    if (wasMoved) return;

    const tile = pointerToTile(e.clientX, e.clientY);
    if (!tile) return;

    if (hasGhost) {
      onPlaceAtTile(tile.tileX, tile.tileY);
      return;
    }

    // Hit-test crops first, then placed objects
    const hitCrop = garden.plantedCrops.find(
      (c) =>
        tile.tileX >= c.originX &&
        tile.tileX < c.originX + c.width &&
        tile.tileY >= c.originY &&
        tile.tileY < c.originY + c.height
    );
    if (hitCrop) {
      onSelectEntity({ kind: 'crop', crop: hitCrop });
      return;
    }
    const hitObj = garden.placedObjects.find(
      (o) =>
        tile.tileX >= o.originX &&
        tile.tileX < o.originX + o.width &&
        tile.tileY >= o.originY &&
        tile.tileY < o.originY + o.height
    );
    if (hitObj) {
      onSelectEntity({ kind: 'object', obj: hitObj });
      return;
    }
    onSelectEntity(null);
  };

  const handleWheel = (e: React.WheelEvent<HTMLCanvasElement>) => {
    e.preventDefault();
    const factor = e.deltaY < 0 ? 1.1 : 0.9;
    setCam((prev) => ({
      ...prev,
      zoom: Math.max(0.6, Math.min(1.8, Number((prev.zoom * factor).toFixed(2)))),
    }));
  };

  const recenter = () => {
    const z = getDefaultZoom(size.width, size.height);
    const c = tileToIso(15.5, 15.0);
    setCam({ x: -c.x * z, y: -c.y * z, zoom: z });
  };

  return (
    <div
      ref={containerRef}
      className="relative w-full h-[50vh] min-h-[360px] max-h-[540px] rounded-2xl overflow-hidden border border-midnight/15 dark:border-[#F0EDF6]/16 bg-[#25243F] select-none touch-none"
    >
      <canvas
        ref={canvasRef}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerLeave={() => {
          dragRef.current.active = false;
          setHoveredTile(null);
        }}
        onWheel={handleWheel}
        className={`w-full h-full block ${hasGhost ? 'cursor-crosshair' : 'cursor-grab active:cursor-grabbing'}`}
        aria-label="Interactive isometric My Garden world"
      />

      {/* Compact Camera Controls */}
      <div className="absolute bottom-4 right-4 flex items-center gap-1.5 rounded-xl bg-[#141326]/72 border border-[#F0EDF6]/18 p-1 backdrop-blur-sm">
        <button
          type="button"
          onClick={() => setCam((p) => ({ ...p, zoom: Math.min(1.8, Number((p.zoom + 0.15).toFixed(2))) }))}
          aria-label="Zoom in"
          className="p-1.5 rounded-lg text-[#F0EDF6] hover:bg-[#F0EDF6]/14 cursor-pointer"
        >
          <ZoomIn className="w-4 h-4" />
        </button>
        <button
          type="button"
          onClick={() => setCam((p) => ({ ...p, zoom: Math.max(0.6, Number((p.zoom - 0.15).toFixed(2))) }))}
          aria-label="Zoom out"
          className="p-1.5 rounded-lg text-[#F0EDF6] hover:bg-[#F0EDF6]/14 cursor-pointer"
        >
          <ZoomOut className="w-4 h-4" />
        </button>
        <button
          type="button"
          onClick={recenter}
          aria-label="Re-center on Starter Meadow"
          className="p-1.5 rounded-lg text-[#F0EDF6] hover:bg-[#F0EDF6]/14 cursor-pointer"
        >
          <LocateFixed className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
}
