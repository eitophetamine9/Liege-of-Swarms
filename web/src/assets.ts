export interface SpriteEntry {
  path: string;
  category: string;
  width: number;
  height: number;
  tilesW: number;
  tilesH: number;
}

export interface AssetManifest {
  version: number;
  baseTilePixels: number;
  scaling: string;
  paletteTheme: string;
  sprites: Record<string, SpriteEntry>;
}

export interface LoadedSprite {
  key: string;
  entry: SpriteEntry;
  image: HTMLImageElement;
  alphaMask: Uint8Array | null;
  maskWidth: number;
  maskHeight: number;
}

export interface AssetBundle {
  manifest: AssetManifest;
  sprites: Map<string, LoadedSprite>;
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`Failed to load sprite image: ${src}`));
    img.src = src;
  });
}

export async function loadAssetBundle(manifestUrl: string): Promise<AssetBundle> {
  const response = await fetch(manifestUrl);
  if (!response.ok) {
    throw new Error(`Failed to load asset manifest: ${response.status}`);
  }
  const manifest = (await response.json()) as AssetManifest;
  const sprites = new Map<string, LoadedSprite>();
  const entries = Object.entries(manifest.sprites);
  const loadedImages = await Promise.all(
    entries.map(async ([key, entry]) => {
      const image = await loadImage(`./${entry.path}`);
      return { key, entry, image };
    })
  );
  const scratchCanvas = document.createElement("canvas");
  const scratchCtx = scratchCanvas.getContext("2d", { willReadFrequently: true });
  for (const { key, entry, image } of loadedImages) {
    const w = image.naturalWidth || image.width;
    const h = image.naturalHeight || image.height;
    let alphaMask: Uint8Array | null = null;
    if (scratchCtx && w > 0 && h > 0) {
      if (scratchCanvas.width !== w || scratchCanvas.height !== h) {
        scratchCanvas.width = w;
        scratchCanvas.height = h;
      } else {
        scratchCtx.clearRect(0, 0, w, h);
      }
      scratchCtx.drawImage(image, 0, 0, w, h);
      try {
        const imgData = scratchCtx.getImageData(0, 0, w, h).data;
        const mask = new Uint8Array(w * h);
        for (let i = 0; i < w * h; i += 1) {
          mask[i] = (imgData[i * 4 + 3] ?? 0) >= 32 ? 1 : 0;
        }
        alphaMask = mask;
      } catch {
        alphaMask = null;
      }
    }
    sprites.set(key, {
      key,
      entry,
      image,
      alphaMask,
      maskWidth: alphaMask ? w : 0,
      maskHeight: alphaMask ? h : 0,
    });
  }
  return { manifest, sprites };
}
