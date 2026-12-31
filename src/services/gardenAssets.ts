/**
 * Typed sprite manifest and async image cache for My Garden (Option A hand-painted assets).
 * Uses Vite-served root-relative URLs under /src/assets/garden/ (copied to dist/ by vite.config.ts).
 * Applies lightweight offscreen white-backdrop flood-removal on load so white-backed
 * hand-painted illustrations blend cleanly onto the painted isometric meadow.
 */

export interface GardenAssetSpec {
  key: string;
  url: string;
  bundle: 'starter' | 'expansion';
  anchorX: number;
  anchorY: number;
  scale: number;
  /** Strip pure white background into alpha transparency when decoding */
  cutoutWhiteBg?: boolean;
}

export const GARDEN_ASSET_MANIFEST: Record<string, GardenAssetSpec> = {
  'struct-cottage': {
    key: 'struct-cottage',
    url: '/src/assets/garden/starter/struct-cottage.jpg',
    bundle: 'starter',
    anchorX: 0.5,
    anchorY: 0.84,
    scale: 1.0,
    cutoutWhiteBg: true,
  },
  'tree-ancestor': {
    key: 'tree-ancestor',
    url: '/src/assets/garden/starter/tree-ancestor.jpg',
    bundle: 'starter',
    anchorX: 0.5,
    anchorY: 0.88,
    scale: 1.05,
    cutoutWhiteBg: true,
  },
  'crop-daisy': {
    key: 'crop-daisy',
    url: '/src/assets/garden/starter/crop-daisy-mature.jpg',
    bundle: 'starter',
    anchorX: 0.5,
    anchorY: 0.82,
    scale: 0.92,
    cutoutWhiteBg: true,
  },
  'crop-tulip': {
    key: 'crop-tulip',
    url: '/src/assets/garden/starter/crop-tulip-mature.jpg',
    bundle: 'starter',
    anchorX: 0.5,
    anchorY: 0.82,
    scale: 0.92,
    cutoutWhiteBg: true,
  },
  'dec-lantern-glowglass': {
    key: 'dec-lantern-glowglass',
    url: '/src/assets/garden/starter/dec-lantern-glowglass.jpg',
    bundle: 'starter',
    anchorX: 0.5,
    anchorY: 0.88,
    scale: 0.95,
    cutoutWhiteBg: true,
  },
  'dec-fence-wood': {
    key: 'dec-fence-wood',
    url: '/src/assets/garden/starter/dec-fence-wood.jpg',
    bundle: 'starter',
    anchorX: 0.5,
    anchorY: 0.82,
    scale: 0.92,
    cutoutWhiteBg: true,
  },
};

export type LoadedSprite = HTMLCanvasElement | HTMLImageElement;

const spriteCache = new Map<string, LoadedSprite>();
const pendingLoads = new Map<string, Promise<LoadedSprite | null>>();

/**
 * Flood-fills pure/near-white background pixels starting from image borders
 * into smooth alpha transparency while preserving bright highlights inside the sprite.
 */
function stripWhiteBackground(img: HTMLImageElement): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  const maxDim = 512;
  const ratio = Math.min(1, maxDim / Math.max(img.naturalWidth || 1, img.naturalHeight || 1));
  const w = Math.max(1, Math.round((img.naturalWidth || 1) * ratio));
  const h = Math.max(1, Math.round((img.naturalHeight || 1) * ratio));
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return canvas;
  ctx.drawImage(img, 0, 0, w, h);

  try {
    const imgData = ctx.getImageData(0, 0, w, h);
    const data = imgData.data;
    const visited = new Uint8Array(w * h);
    const queue = new Int32Array(w * h);
    let head = 0;
    let tail = 0;

    const isBgPixel = (idx: number): boolean => {
      const r = data[idx];
      const g = data[idx + 1];
      const b = data[idx + 2];
      return r >= 232 && g >= 232 && b >= 230;
    };

    const pushIfBg = (x: number, y: number) => {
      if (x < 0 || y < 0 || x >= w || y >= h) return;
      const p = y * w + x;
      if (visited[p]) return;
      if (isBgPixel(p * 4)) {
        visited[p] = 1;
        queue[tail++] = p;
      }
    };

    for (let x = 0; x < w; x++) {
      pushIfBg(x, 0);
      pushIfBg(x, h - 1);
    }
    for (let y = 0; y < h; y++) {
      pushIfBg(0, y);
      pushIfBg(w - 1, y);
    }

    while (head < tail) {
      const p = queue[head++];
      const px = p % w;
      const py = (p - px) / w;
      const i = p * 4;
      const r = data[i];
      const g = data[i + 1];
      const b = data[i + 2];
      const lum = (r + g + b) / 3;
      // Soft feathering on near-white anti-aliased edges
      data[i + 3] = lum >= 244 ? 0 : Math.max(0, Math.round(((244 - lum) / 14) * 180));

      pushIfBg(px - 1, py);
      pushIfBg(px + 1, py);
      pushIfBg(px, py - 1);
      pushIfBg(px, py + 1);
    }

    ctx.putImageData(imgData, 0, 0);
  } catch {
    // Keep original rendered image if pixel access is unavailable
  }
  return canvas;
}

export function getCachedSprite(key: string): LoadedSprite | null {
  return spriteCache.get(key) ?? null;
}

export function loadGardenSprite(key: string): Promise<LoadedSprite | null> {
  const existing = spriteCache.get(key);
  if (existing) return Promise.resolve(existing);

  const inflight = pendingLoads.get(key);
  if (inflight) return inflight;

  const spec = GARDEN_ASSET_MANIFEST[key];
  if (!spec || typeof window === 'undefined') return Promise.resolve(null);

  const promise = new Promise<LoadedSprite | null>((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      const result: LoadedSprite = spec.cutoutWhiteBg ? stripWhiteBackground(img) : img;
      spriteCache.set(key, result);
      pendingLoads.delete(key);
      resolve(result);
    };
    img.onerror = () => {
      pendingLoads.delete(key);
      resolve(null);
    };
    img.src = spec.url;
  });

  pendingLoads.set(key, promise);
  return promise;
}

export function preloadStarterGardenBundle(onUpdate?: () => void): void {
  const starterKeys = Object.values(GARDEN_ASSET_MANIFEST)
    .filter((spec) => spec.bundle === 'starter')
    .map((spec) => spec.key);

  for (const key of starterKeys) {
    void loadGardenSprite(key).then((sprite) => {
      if (sprite && onUpdate) onUpdate();
    });
  }
}
