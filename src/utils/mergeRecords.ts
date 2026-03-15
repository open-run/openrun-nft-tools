import fs from "fs";
import type {
  GroupMetadataResult,
  NFTRecord,
  Category,
  Rarity,
} from "../types";

const VALID_RARITIES: Rarity[] = ["common", "rare", "epic"];

function camelToSnake(str: string): string {
  return str.replace(/([a-z])([A-Z])/g, "$1_$2").toLowerCase();
}

interface MetadataJson {
  description?: string;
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

function extractDescription(metadata: MetadataJson | null, fallbackCategory: string): string | null {
  if (metadata?.description) return metadata.description;
  return `${fallbackCategory} 파츠입니다.`;
}

interface MergePair {
  avatar?: GroupMetadataResult;
  thumbnail?: GroupMetadataResult;
}

export function mergeMetadataToRecords(
  metadataResults: GroupMetadataResult[]
): NFTRecord[] {
  if (metadataResults.length === 0) return [];

  // Group by name
  const groups = new Map<string, MergePair>();
  for (const entry of metadataResults) {
    const existing = groups.get(entry.name) ?? {};
    if (entry.parentFolder === "avatar") {
      existing.avatar = entry;
    } else if (entry.parentFolder === "thumbnail") {
      existing.thumbnail = entry;
    }
    groups.set(entry.name, existing);
  }

  const records: NFTRecord[] = [];

  for (const [name, pair] of groups) {
    const primary = pair.avatar ?? pair.thumbnail!;

    // Warn about orphans
    if (!pair.avatar) {
      console.warn(`[WARN] "${name}" has thumbnail but no avatar. avatarCid will be null.`);
    }
    if (!pair.thumbnail) {
      console.warn(`[WARN] "${name}" has avatar but no thumbnail. thumbnailCid will be null.`);
    }

    // Read metadata from the primary entry's JSON file
    const metadata = readMetadataJson(primary.filePath);
    const rarity = extractRarity(metadata);
    const description = extractDescription(metadata, primary.category);
    const category = camelToSnake(primary.category) as Category;

    records.push({
      tokenId: BigInt("0x" + primary.nameHash),
      name,
      description,
      category,
      rarity,
      thumbnailCid: pair.thumbnail?.imageCID ?? null,
      avatarCid: pair.avatar?.imageCID ?? null,
    });
  }

  return records;
}
