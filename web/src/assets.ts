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
  await Promise.all(
    entries.map(async ([key, entry]) => {
      const image = await loadImage(`./${entry.path}`);
      sprites.set(key, { key, entry, image });
    })
  );
  return { manifest, sprites };
}
