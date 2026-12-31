import type { GardenState, PlacedObject, PlantedCrop, SeasonType, TileFootprint } from '../../types/universe';
import type { DreamscapePeriod } from '../../services/dreamscapeTime';
import {
  GARDEN_CATALOG_MAP,
  GARDEN_REGIONS,
  LANDMARK_ITEMS,
  TILE_HEIGHT,
  TILE_WIDTH,
} from '../../services/gardenCatalog';
import { getPlantGrowthInfo, isFootprintInsideRegion, tileToIso } from '../../services/gardenEngine';
import { GARDEN_ASSET_MANIFEST, getCachedSprite } from '../../services/gardenAssets';

export interface SeasonPalette {
  skyTop: string;
  skyBottom: string;
  grassA: string;
  grassB: string;
  grassStroke: string;
  soil: string;
  soilDark: string;
  waterA: string;
  waterB: string;
  pathTop: string;
  pathStone: string;
  mistEdge: string;
  particleColor: string;
}

const SEASON_PALETTES: Record<SeasonType, SeasonPalette> = {
  spring: {
    skyTop: '#2D2A4A',
    skyBottom: '#4E5875',
    grassA: '#8FB2A1',
    grassB: '#85A998',
    grassStroke: 'rgba(37,36,63,0.08)',
    soil: '#7B6263',
    soilDark: '#5E494D',
    waterA: '#7FAAC7',
    waterB: '#5D87A8',
    pathTop: '#DDD9E8',
    pathStone: '#BDB7CE',
    mistEdge: 'rgba(169,154,205,0.22)',
    particleColor: 'rgba(240,221,231,0.85)',
  },
  summer: {
    skyTop: '#242B47',
    skyBottom: '#4B6B86',
    grassA: '#7EA896',
    grassB: '#739D8B',
    grassStroke: 'rgba(37,36,63,0.09)',
    soil: '#745B59',
    soilDark: '#574242',
    waterA: '#78A6C7',
    waterB: '#4E7C9F',
    pathTop: '#E2DFEB',
    pathStone: '#C2BDD2',
    mistEdge: 'rgba(157,188,208,0.2)',
    particleColor: 'rgba(248,236,192,0.88)',
  },
  autumn: {
    skyTop: '#312640',
    skyBottom: '#654F6B',
    grassA: '#A69D89',
    grassB: '#9B907B',
    grassStroke: 'rgba(37,36,63,0.1)',
    soil: '#6E5252',
    soilDark: '#523B3B',
    waterA: '#7E9FB9',
    waterB: '#5C7B96',
    pathTop: '#DFD8DE',
    pathStone: '#BDB3BE',
    mistEdge: 'rgba(216,169,189,0.2)',
    particleColor: 'rgba(222,168,140,0.85)',
  },
  winter: {
    skyTop: '#1A1A32',
    skyBottom: '#343A5C',
    grassA: '#CBD7E3',
    grassB: '#C1CEDC',
    grassStroke: 'rgba(37,36,63,0.09)',
    soil: '#787283',
    soilDark: '#5B5566',
    waterA: '#8CB1CC',
    waterB: '#6C91B0',
    pathTop: '#ECEAF3',
    pathStone: '#C9C6D8',
    mistEdge: 'rgba(240,237,246,0.28)',
    particleColor: 'rgba(245,244,252,0.9)',
  },
};

function drawDiamond(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  w: number,
  h: number
) {
  ctx.beginPath();
  ctx.moveTo(cx, cy - h / 2);
  ctx.lineTo(cx + w / 2, cy);
  ctx.lineTo(cx, cy + h / 2);
  ctx.lineTo(cx - w / 2, cy);
  ctx.closePath();
}

function getFootprintCenter(fp: TileFootprint): { x: number; y: number } {
  const cX = fp.originX + fp.width / 2 - 0.5;
  const cY = fp.originY + fp.height / 2 - 0.5;
  return tileToIso(cX, cY);
}

function drawContactShadow(ctx: CanvasRenderingContext2D, x: number, y: number, rx: number, ry: number, alpha = 0.24) {
  ctx.save();
  ctx.fillStyle = `rgba(26, 22, 46, ${alpha})`;
  ctx.beginPath();
  ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawSpriteOrFallback(
  ctx: CanvasRenderingContext2D,
  assetKey: string,
  cx: number,
  cy: number,
  widthTiles: number,
  heightTiles: number,
  scaleFactor = 1,
  label?: string
) {
  const sprite = getCachedSprite(assetKey);
  const spec = GARDEN_ASSET_MANIFEST[assetKey];
  const baseW = TILE_WIDTH * Math.max(widthTiles, heightTiles) * 0.92 * (spec?.scale ?? 1) * scaleFactor;

  if (sprite && spec) {
    const sw = sprite instanceof HTMLCanvasElement ? sprite.width : sprite.naturalWidth;
    const sh = sprite instanceof HTMLCanvasElement ? sprite.height : sprite.naturalHeight;
    if (sw > 0 && sh > 0) {
      const drawW = baseW;
      const drawH = (sh / sw) * drawW;
      const dx = cx - drawW * spec.anchorX;
      const dy = cy - drawH * spec.anchorY + TILE_HEIGHT * 0.34;
      ctx.save();
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(sprite, dx, dy, drawW, drawH);
      ctx.restore();
      return;
    }
  }

  // Minimal painterly loading silhouette only while an image asset loads
  ctx.save();
  const r = Math.max(12, baseW * 0.26);
  ctx.fillStyle = 'rgba(169, 154, 205, 0.45)';
  ctx.beginPath();
  ctx.ellipse(cx, cy - r * 0.5, r, r * 1.05, 0, 0, Math.PI * 2);
  ctx.fill();
  if (label) {
    ctx.fillStyle = 'rgba(37, 36, 63, 0.72)';
    ctx.font = '500 9px "Plus Jakarta Sans", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(label.slice(0, 12), cx, cy - r * 0.4);
  }
  ctx.restore();
}

export interface PaintGardenOptions {
  ctx: CanvasRenderingContext2D;
  width: number;
  height: number;
  garden: GardenState;
  season: SeasonType;
  period: DreamscapePeriod;
  cameraX: number;
  cameraY: number;
  zoom: number;
  timeSec: number;
  nowMs: number;
  hoveredTile: { tileX: number; tileY: number } | null;
  placementGhost: { itemId: string; width: number; height: number; valid: boolean } | null;
  selectedId: string | null;
  reducedMotion: boolean;
}

export function paintGardenScene(opts: PaintGardenOptions): void {
  const {
    ctx,
    width,
    height,
    garden,
    season,
    period,
    cameraX,
    cameraY,
    zoom,
    timeSec,
    nowMs,
    hoveredTile,
    placementGhost,
    selectedId,
    reducedMotion,
  } = opts;

  const pal = SEASON_PALETTES[season];

  // 1. Atmospheric sky / mist canvas background
  const bgGrad = ctx.createLinearGradient(0, 0, 0, height);
  bgGrad.addColorStop(0, period === 'moonlight' ? '#141326' : period === 'golden' ? '#3B2F4D' : '#25243F');
  bgGrad.addColorStop(0.55, period === 'moonlight' ? '#1E1D38' : period === 'golden' ? '#584463' : '#35385A');
  bgGrad.addColorStop(1, period === 'moonlight' ? '#16152B' : '#2A2847');
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, width, height);

  // Soft distant floating aura
  const aura = ctx.createRadialGradient(width * 0.25, height * 0.18, 20, width * 0.25, height * 0.18, width * 0.6);
  aura.addColorStop(0, period === 'golden' ? 'rgba(216,169,189,0.2)' : 'rgba(157,188,208,0.16)');
  aura.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = aura;
  ctx.fillRect(0, 0, width, height);

  ctx.save();
  ctx.translate(width / 2 + cameraX, height / 2 + cameraY);
  ctx.scale(zoom, zoom);

  // Visible world rectangle for frustum culling
  const invW = width / (2 * zoom);
  const invH = height / (2 * zoom);
  const viewMinX = -cameraX / zoom - invW - TILE_WIDTH * 2;
  const viewMaxX = -cameraX / zoom + invW + TILE_WIDTH * 2;
  const viewMinY = -cameraY / zoom - invH - TILE_HEIGHT * 4;
  const viewMaxY = -cameraY / zoom + invH + TILE_HEIGHT * 4;

  // Lookup sets
  const soilSet = new Set<string>(garden.soilPlots.map((p) => `${p.x},${p.y}`));
  for (const c of garden.plantedCrops) soilSet.add(`${c.originX},${c.originY}`);
  const pondSet = new Set<string>();
  const pathSet = new Set<string>();
  for (const obj of garden.placedObjects) {
    if (obj.itemId === 'landmark-pond') {
      for (let dy = 0; dy < obj.height; dy++) {
        for (let dx = 0; dx < obj.width; dx++) {
          pondSet.add(`${obj.originX + dx},${obj.originY + dy}`);
        }
      }
    } else if (obj.itemId === 'dec-path') {
      pathSet.add(`${obj.originX},${obj.originY}`);
    }
  }

  // 2. Render ONLY unlocked regions at full detail (frustum-culled)
  for (const regionId of garden.unlockedRegions) {
    const reg = GARDEN_REGIONS.find((r) => r.id === regionId);
    if (!reg) continue;

    // Subtle floating island earth cliff under region border
    for (let y = reg.originY; y < reg.originY + reg.height; y++) {
      for (let x = reg.originX; x < reg.originX + reg.width; x++) {
        const iso = tileToIso(x, y);
        if (iso.x < viewMinX || iso.x > viewMaxX || iso.y < viewMinY || iso.y > viewMaxY) continue;

        const key = `${x},${y}`;
        const isChecker = (x + y) % 2 === 0;
        const isWater = pondSet.has(key);
        const isSoil = soilSet.has(key);
        const isPath = pathSet.has(key);

        // Extruded island edge along south/east outer edges of Starter Meadow
        const isSouthEdge = y === reg.originY + reg.height - 1;
        const isEastEdge = x === reg.originX + reg.width - 1;
        if (isSouthEdge) {
          ctx.fillStyle = '#4B3E57';
          ctx.beginPath();
          ctx.moveTo(iso.x - TILE_WIDTH / 2, iso.y);
          ctx.lineTo(iso.x, iso.y + TILE_HEIGHT / 2);
          ctx.lineTo(iso.x, iso.y + TILE_HEIGHT / 2 + 18);
          ctx.lineTo(iso.x - TILE_WIDTH / 2, iso.y + 18);
          ctx.closePath();
          ctx.fill();
        }
        if (isEastEdge) {
          ctx.fillStyle = '#382E46';
          ctx.beginPath();
          ctx.moveTo(iso.x + TILE_WIDTH / 2, iso.y);
          ctx.lineTo(iso.x, iso.y + TILE_HEIGHT / 2);
          ctx.lineTo(iso.x, iso.y + TILE_HEIGHT / 2 + 18);
          ctx.lineTo(iso.x + TILE_WIDTH / 2, iso.y + 18);
          ctx.closePath();
          ctx.fill();
        }

        // Top terrain diamond
        drawDiamond(ctx, iso.x, iso.y, TILE_WIDTH, TILE_HEIGHT);
        if (isWater) {
          const wGrad = ctx.createLinearGradient(iso.x - 20, iso.y - 12, iso.x + 20, iso.y + 12);
          wGrad.addColorStop(0, pal.waterA);
          wGrad.addColorStop(1, pal.waterB);
          ctx.fillStyle = wGrad;
          ctx.fill();
          // Subtle ripple shimmer
          if (!reducedMotion) {
            const ripple = Math.sin(timeSec * 1.6 + x * 1.7 + y * 0.9) * 0.5 + 0.5;
            ctx.strokeStyle = `rgba(240,237,246,${0.14 + ripple * 0.16})`;
            ctx.lineWidth = 1;
            ctx.beginPath();
            ctx.ellipse(iso.x, iso.y, 12 + ripple * 10, 4 + ripple * 3, 0, 0, Math.PI * 2);
            ctx.stroke();
          }
        } else {
          ctx.fillStyle = isChecker ? pal.grassA : pal.grassB;
          ctx.fill();
          ctx.strokeStyle = pal.grassStroke;
          ctx.lineWidth = 0.8;
          ctx.stroke();
        }

        // 3. Tilled soil plot inset
        if (isSoil && !isWater) {
          drawDiamond(ctx, iso.x, iso.y, TILE_WIDTH * 0.78, TILE_HEIGHT * 0.78);
          ctx.fillStyle = pal.soil;
          ctx.fill();
          ctx.strokeStyle = pal.soilDark;
          ctx.lineWidth = 1;
          ctx.stroke();
        }

        // 4. Cobblestone path stepping stones
        if (isPath && !isWater) {
          ctx.save();
          ctx.fillStyle = pal.pathTop;
          ctx.strokeStyle = pal.pathStone;
          ctx.lineWidth = 1;
          const stones = [
            [-14, -3, 11, 6],
            [6, -7, 10, 5],
            [12, 4, 11, 5.5],
            [-6, 7, 12, 5.5],
          ];
          for (const [sx, sy, rw, rh] of stones) {
            ctx.beginPath();
            ctx.ellipse(iso.x + sx, iso.y + sy, rw, rh, 0, 0, Math.PI * 2);
            ctx.fill();
            ctx.stroke();
          }
          ctx.restore();
        }
      }
    }
  }

  // Lightweight mist borders for locked regions (no full-detail locked tiles rendered)
  const lockedLabelQueue: { label: string; worldX: number; worldY: number }[] = [];
  for (const reg of GARDEN_REGIONS) {
    if (garden.unlockedRegions.includes(reg.id)) continue;
    const center = getFootprintCenter(reg);
    if (center.x < viewMinX - 240 || center.x > viewMaxX + 240 || center.y < viewMinY - 180 || center.y > viewMaxY + 180) {
      continue;
    }
    ctx.save();
    ctx.fillStyle = 'rgba(169, 154, 205, 0.08)';
    ctx.strokeStyle = 'rgba(157, 188, 208, 0.28)';
    ctx.setLineDash([5, 6]);
    const corners = [
      tileToIso(reg.originX, reg.originY),
      tileToIso(reg.originX + reg.width - 1, reg.originY),
      tileToIso(reg.originX + reg.width - 1, reg.originY + reg.height - 1),
      tileToIso(reg.originX, reg.originY + reg.height - 1),
    ];
    ctx.beginPath();
    ctx.moveTo(corners[0].x, corners[0].y - TILE_HEIGHT / 2);
    ctx.lineTo(corners[1].x + TILE_WIDTH / 2, corners[1].y);
    ctx.lineTo(corners[2].x, corners[2].y + TILE_HEIGHT / 2);
    ctx.lineTo(corners[3].x - TILE_WIDTH / 2, corners[3].y);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
    lockedLabelQueue.push({
      label: `🔒 ${reg.name} · Lvl ${reg.unlockLevel}`,
      worldX: center.x,
      worldY: center.y,
    });
  }

  // Hover & Placement ghost outline
  if (hoveredTile) {
    const gw = placementGhost?.width ?? 1;
    const gh = placementGhost?.height ?? 1;
    for (let dy = 0; dy < gh; dy++) {
      for (let dx = 0; dx < gw; dx++) {
        const tx = hoveredTile.tileX + dx;
        const ty = hoveredTile.tileY + dy;
        const inside = garden.unlockedRegions.some((rid) => {
          const reg = GARDEN_REGIONS.find((r) => r.id === rid);
          return reg ? isFootprintInsideRegion({ originX: tx, originY: ty, width: 1, height: 1 }, reg) : false;
        });
        if (!inside && !placementGhost) continue;
        const iso = tileToIso(tx, ty);
        drawDiamond(ctx, iso.x, iso.y, TILE_WIDTH - 4, TILE_HEIGHT - 2);
        ctx.fillStyle = placementGhost
          ? placementGhost.valid
            ? 'rgba(168,199,183,0.34)'
            : 'rgba(216,120,140,0.34)'
          : 'rgba(240,237,246,0.18)';
        ctx.fill();
        ctx.strokeStyle = placementGhost
          ? placementGhost.valid
            ? '#A8C7B7'
            : '#D8788C'
          : 'rgba(240,237,246,0.55)';
        ctx.lineWidth = 1.6;
        ctx.stroke();
      }
    }
  }

  // 5 & 6. Depth-sorted entities (painter's algorithm)
  type DrawEntry =
    | { kind: 'object'; depth: number; obj: PlacedObject }
    | { kind: 'crop'; depth: number; crop: PlantedCrop };

  const entries: DrawEntry[] = [];
  for (const obj of garden.placedObjects) {
    if (obj.itemId === 'landmark-pond' || obj.itemId === 'dec-path') continue;
    entries.push({
      kind: 'object',
      depth: obj.originX + obj.width - 1 + obj.originY + obj.height - 1,
      obj,
    });
  }
  for (const crop of garden.plantedCrops) {
    entries.push({
      kind: 'crop',
      depth: crop.originX + crop.originY + 0.2,
      crop,
    });
  }
  entries.sort((a, b) => a.depth - b.depth);

  const lanternPositions: { x: number; y: number }[] = [];

  for (const entry of entries) {
    if (entry.kind === 'object') {
      const obj = entry.obj;
      const center = getFootprintCenter(obj);
      if (center.x < viewMinX - 240 || center.x > viewMaxX + 240 || center.y < viewMinY - 260 || center.y > viewMaxY + 260) {
        continue;
      }
      const landmark = LANDMARK_ITEMS[obj.itemId];
      const def = GARDEN_CATALOG_MAP.get(obj.itemId);
      const assetKey = landmark?.assetKey ?? def?.assetKey ?? obj.itemId;
      const label = landmark?.name ?? def?.name ?? obj.itemId;

      drawContactShadow(ctx, center.x, center.y + 8, obj.width * 24, obj.height * 12, 0.24);
      drawSpriteOrFallback(ctx, assetKey, center.x, center.y, obj.width, obj.height, 1, label);

      if (obj.itemId === 'dec-lantern' || obj.itemId === 'seas-blossom-lamp') {
        lanternPositions.push({ x: center.x, y: center.y - 24 });
      }
      if (selectedId === obj.id) {
        drawDiamond(ctx, center.x, center.y, TILE_WIDTH * obj.width * 0.55, TILE_HEIGHT * obj.height * 0.55);
        ctx.strokeStyle = '#F0EDF6';
        ctx.lineWidth = 2;
        ctx.stroke();
      }
    } else {
      const crop = entry.crop;
      const center = getFootprintCenter(crop);
      if (center.x < viewMinX - 160 || center.x > viewMaxX + 160 || center.y < viewMinY - 160 || center.y > viewMaxY + 160) {
        continue;
      }
      const growth = getPlantGrowthInfo(crop, nowMs);
      const def = GARDEN_CATALOG_MAP.get(crop.itemId);
      const assetKey = def?.assetKey ?? crop.itemId;

      // Scale sprite smoothly across 5 real-time stages
      const stageScale =
        growth.stage === 'seed'
          ? 0.28
          : growth.stage === 'sprout'
          ? 0.45
          : growth.stage === 'young'
          ? 0.64
          : growth.stage === 'growing'
          ? 0.82
          : 1.0;

      if (growth.stage === 'seed') {
        // Fresh mound with tiny glowing seed marker
        ctx.save();
        ctx.fillStyle = '#533E40';
        ctx.beginPath();
        ctx.ellipse(center.x, center.y + 2, 10, 5, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#F0EDF6';
        ctx.beginPath();
        ctx.arc(center.x, center.y - 1, 2.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      } else {
        drawContactShadow(ctx, center.x, center.y + 5, 16 * stageScale, 7 * stageScale, 0.2);
        drawSpriteOrFallback(
          ctx,
          assetKey,
          center.x,
          center.y,
          crop.width,
          crop.height,
          stageScale,
          def?.name
        );
      }

      // Gentle mature bloom sparkle indicator (never dies!)
      if (growth.isMature && !crop.collectedAtIso) {
        const bob = reducedMotion ? 0 : Math.sin(timeSec * 2.5 + crop.originX) * 3;
        ctx.save();
        ctx.fillStyle = '#F8E9B8';
        ctx.beginPath();
        ctx.arc(center.x, center.y - 44 + bob, 4.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = 'rgba(37,36,63,0.45)';
        ctx.lineWidth = 1;
        ctx.stroke();
        ctx.restore();
      }

      if (selectedId === crop.id) {
        drawDiamond(ctx, center.x, center.y, TILE_WIDTH * 0.8, TILE_HEIGHT * 0.8);
        ctx.strokeStyle = '#A8C7B7';
        ctx.lineWidth = 2;
        ctx.stroke();
      }
    }
  }

  // 7. Lantern warm radial glow halos (stronger at golden/moonlight)
  const glowStrength = period === 'moonlight' ? 0.42 : period === 'golden' ? 0.28 : 0.14;
  for (const pos of lanternPositions) {
    const g = ctx.createRadialGradient(pos.x, pos.y, 4, pos.x, pos.y, 68);
    g.addColorStop(0, `rgba(255, 224, 178, ${glowStrength})`);
    g.addColorStop(1, 'rgba(255, 224, 178, 0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(pos.x, pos.y, 68, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.restore();

  // Draw clamped locked-region labels in screen space so they never clip at edges or behind zoom controls
  if (lockedLabelQueue.length > 0 && width >= 360) {
    ctx.save();
    ctx.font = '500 10.5px "IBM Plex Mono", monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const padX = 14;
    const padY = 18;
    const zoomReserveX = 140;
    const zoomReserveY = 62;
    const placedRects: { x1: number; y1: number; x2: number; y2: number }[] = [];

    for (const item of lockedLabelQueue) {
      const rawSx = width / 2 + cameraX + item.worldX * zoom;
      const rawSy = height / 2 + cameraY + item.worldY * zoom;
      // Only draw labels for regions reasonably close to the viewport
      if (rawSx < -220 || rawSx > width + 220 || rawSy < -180 || rawSy > height + 180) continue;

      const textW = ctx.measureText(item.label).width;
      const pillW = textW + 16;
      const pillH = 22;
      const halfW = pillW / 2;
      const sx = Math.max(halfW + padX, Math.min(width - halfW - padX, rawSx));
      let sy = Math.max(padY + pillH / 2, Math.min(height - padY - pillH / 2, rawSy));

      // Keep clear of the bottom-right zoom controls pill
      if (sx + halfW > width - zoomReserveX && sy + pillH / 2 > height - zoomReserveY) {
        sy = Math.max(padY + pillH / 2, height - zoomReserveY - pillH / 2 - 6);
      }

      const rect = { x1: sx - halfW - 4, y1: sy - pillH / 2 - 4, x2: sx + halfW + 4, y2: sy + pillH / 2 + 4 };
      const collides = placedRects.some(
        (r) => rect.x1 < r.x2 && rect.x2 > r.x1 && rect.y1 < r.y2 && rect.y2 > r.y1
      );
      if (collides) continue;
      placedRects.push(rect);

      ctx.fillStyle = 'rgba(20, 19, 38, 0.58)';
      ctx.strokeStyle = 'rgba(157, 188, 208, 0.32)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.roundRect(sx - halfW, sy - pillH / 2, pillW, pillH, 999);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = 'rgba(240, 237, 246, 0.88)';
      ctx.fillText(item.label, sx, sy + 0.5);
    }
    ctx.restore();
  }

  // Subtle day/night atmospheric screen wash
  if (period === 'moonlight') {
    ctx.fillStyle = 'rgba(20, 19, 44, 0.18)';
    ctx.fillRect(0, 0, width, height);
  } else if (period === 'golden') {
    ctx.fillStyle = 'rgba(216, 152, 138, 0.08)';
    ctx.fillRect(0, 0, width, height);
  }

  // 8. Ambient seasonal particles
  if (garden.ambientEnabled && !reducedMotion) {
    ctx.save();
    ctx.fillStyle = pal.particleColor;
    for (let i = 0; i < 18; i++) {
      const speed = season === 'winter' ? 18 : 12;
      const px = ((i * 97 + timeSec * speed * (i % 2 === 0 ? 1 : 0.7)) % (width + 40)) - 20;
      const py = ((i * 71 + timeSec * (speed * 0.8 + (i % 3) * 3)) % (height + 40)) - 20;
      const size = season === 'summer' ? 2.2 : 3.2;
      ctx.globalAlpha = 0.25 + (Math.sin(timeSec * 1.4 + i) * 0.5 + 0.5) * 0.5;
      ctx.beginPath();
      ctx.ellipse(px, py, size, size * (season === 'spring' ? 0.6 : 1), i, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }
}
