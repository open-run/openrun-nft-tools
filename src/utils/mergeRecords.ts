import fs from "fs";
import type {
  GroupMetadataResult,
  NftWithTokens,
  NftTokenRecord,
  Category,
  Rarity,
} from "../types";

const VALID_RARITIES: Rarity[] = ["common", "rare", "epic"];

function camelToSnake(str: string): string {
  return str.replace(/([a-z])([A-Z])/g, "$1_$2").toLowerCase();
}

interface MetadataJson {
  attributes?: { trait_type: string; value: string }[];
}

function readMetadataJson(filePath: string): MetadataJson | null {
  try {
    const raw = fs.readFileSync(filePath, "utf-8");
    return JSON.parse(raw) as MetadataJson;
  } catch {
    console.warn(`[WARN] Could not read metadata file: ${filePath}. Using defaults.`);
    return null;
  }
}

function extractRarity(metadata: MetadataJson | null): Rarity {
  if (!metadata?.attributes) return "common";
  const attr = metadata.attributes.find((a) => a.trait_type === "rarity");
  if (attr && VALID_RARITIES.includes(attr.value as Rarity)) {
    return attr.value as Rarity;
  }
  return "common";
}

/** Split imageCID into cid + filename. Folder CIDs contain a `/`. */
function splitCidAndFile(imageCID: string): { cid: string; file: string | null } {
  const slashIdx = imageCID.indexOf("/");
  if (slashIdx === -1) return { cid: imageCID, file: null };
  return { cid: imageCID.substring(0, slashIdx), file: imageCID.substring(slashIdx + 1) };
}

/** Strip 앞_/뒤_ prefix and return { baseName, prefix }.
 *  Normalizes to NFC first — macOS stores filenames in NFD (decomposed Hangul). */
function parseAvatarName(name: string): { baseName: string; prefix: "앞" | "뒤" | null } {
  const nfc = name.normalize("NFC");
  if (nfc.startsWith("앞_")) return { baseName: nfc.substring(2), prefix: "앞" };
  if (nfc.startsWith("뒤_")) return { baseName: nfc.substring(2), prefix: "뒤" };
  return { baseName: nfc, prefix: null };
}

interface MergeGroup {
  avatarFront?: GroupMetadataResult;
  avatarBack?: GroupMetadataResult;
  thumbnail?: GroupMetadataResult;
  category: string;
}

export function mergeMetadataToRecords(
  metadataResults: GroupMetadataResult[]
): NftWithTokens[] {
  if (metadataResults.length === 0) return [];

  // Group by NFT base name (thumbnail / avatar share one row)
  const groups = new Map<string, MergeGroup>();

  for (const entry of metadataResults) {
    if (entry.parentFolder === "thumbnail") {
      const key = entry.name.normalize("NFC");
      const existing = groups.get(key) ?? { category: entry.category };
      existing.thumbnail = entry;
      groups.set(key, existing);
    } else if (entry.parentFolder === "avatar") {
      const { baseName, prefix } = parseAvatarName(entry.name);
      const key = baseName;
      const existing = groups.get(key) ?? { category: entry.category };
      if (prefix === "뒤") {
        existing.avatarBack = entry;
      } else {
        // 앞_ prefix or no prefix → primary avatar
        existing.avatarFront = entry;
      }
      groups.set(key, existing);
    }
  }

  const results: NftWithTokens[] = [];

  for (const [nftName, group] of groups) {
    const primary = group.avatarFront ?? group.thumbnail!;

    // Warn about orphans
    if (!group.avatarFront && !group.avatarBack) {
      console.warn(`[WARN] "${nftName}" has thumbnail but no avatar. avatarCid will be null.`);
    }
    if (!group.thumbnail) {
      console.warn(`[WARN] "${nftName}" has avatar but no thumbnail. thumbnailCid will be null.`);
    }

    // Read metadata from the primary entry's JSON file
    const metadata = readMetadataJson(primary.filePath);
    const rarity = extractRarity(metadata);
    const category = camelToSnake(group.category) as Category;

    // Build CID + filename pairs
    const thumb = group.thumbnail ? splitCidAndFile(group.thumbnail.imageCID) : null;
    const av1 = group.avatarFront ? splitCidAndFile(group.avatarFront.imageCID) : null;
    const av2 = group.avatarBack ? splitCidAndFile(group.avatarBack.imageCID) : null;

    // Build token records
    const tokens: NftTokenRecord[] = [];
    if (group.thumbnail) {
      tokens.push({ tokenId: BigInt(group.thumbnail.nameHash), imageRole: "thumbnail" });
    }
    if (group.avatarFront) {
      tokens.push({ tokenId: BigInt(group.avatarFront.nameHash), imageRole: "avatar" });
    }
    if (group.avatarBack) {
      tokens.push({ tokenId: BigInt(group.avatarBack.nameHash), imageRole: "avatar_back" });
    }

    results.push({
      nft: {
        name: nftName,
        category,
        rarity,
        thumbnailCid: thumb?.cid ?? null,
        thumbnailFile: thumb?.file ?? null,
        avatarCid: av1?.cid ?? null,
        avatarFile: av1?.file ?? null,
        avatar2Cid: av2?.cid ?? null,
        avatar2File: av2?.file ?? null,
      },
      tokens,
    });
  }

  return results;
}
