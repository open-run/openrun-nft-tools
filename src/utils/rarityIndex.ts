import fs from "fs";
import path from "path";

export type RarityIndex = Map<string, Map<string, string>>;

/**
 * rarity.json: { "rare": { "avatar": ["skin2", ...], "thumbnail": [...] }, "epic": { ... } }
 * First listed rarity wins if the same name appears under multiple tiers.
 */
function _buildRarityIndex(raw: unknown): RarityIndex {
  const index: RarityIndex = new Map();
  if (!raw || typeof raw !== "object") {
    return index;
  }
  for (const [rarity, byParent] of Object.entries(raw as Record<string, unknown>)) {
    if (!byParent || typeof byParent !== "object") {
      continue;
    }
    for (const [parentFolder, names] of Object.entries(
      byParent as Record<string, unknown>
    )) {
      if (!Array.isArray(names)) {
        continue;
      }
      for (const name of names) {
        if (typeof name !== "string") {
          continue;
        }
        let perParent = index.get(parentFolder);
        if (!perParent) {
          perParent = new Map<string, string>();
          index.set(parentFolder, perParent);
        }
        // NFC-normalize keys: rarity.json is human-edited (NFC), while lookup
        // keys come from filenames (NFD on macOS) — normalize both sides.
        const key = name.normalize("NFC");
        if (!perParent.has(key)) {
          perParent.set(key, rarity);
        }
      }
    }
  }
  return index;
}

export function loadRarityIndex(imagesDir: string | undefined): RarityIndex {
  if (!imagesDir) {
    return new Map();
  }
  const rarityPath = path.join(path.resolve(imagesDir), "rarity.json");
  if (!fs.existsSync(rarityPath)) {
    return new Map();
  }
  try {
    const raw: unknown = JSON.parse(fs.readFileSync(rarityPath, "utf-8"));
    return _buildRarityIndex(raw);
  } catch {
    return new Map();
  }
}

/**
 * Resolve rarity for an item, trying each key in order (e.g. the file's base
 * name first, then its subfolder name — rarity.json may key either).
 */
export function resolveRarity(
  index: RarityIndex,
  parentFolder: string,
  itemKeys: string | string[]
): string {
  const keys = Array.isArray(itemKeys) ? itemKeys : [itemKeys];
  const perParent = index.get(parentFolder);
  if (perParent) {
    for (const key of keys) {
      // normalize to match the NFC-normalized index keys (file names are NFD on macOS)
      const rarity = perParent.get(key.normalize("NFC"));
      if (rarity) return rarity;
    }
  }
  return "common";
}
