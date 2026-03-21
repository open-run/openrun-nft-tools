import fs from "fs";
import path from "path";
import { keccak256, toUtf8Bytes } from "ethers";
import {
  NFTMetadata,
  GroupedUploadResults,
  GroupMetadataResult,
  GroupUploadResult,
  GroupUploadItem,
} from "../types";
import { loadRarityIndex, resolveRarity } from "../utils/rarityIndex";

const IMAGE_EXTENSIONS = [".png", ".jpg", ".jpeg", ".gif", ".svg", ".webp"];

function isImageFile(fileName: string): boolean {
  return IMAGE_EXTENSIONS.includes(path.extname(fileName).toLowerCase());
}

function baseNameWithoutExt(fileName: string): string {
  return path.basename(fileName, path.extname(fileName));
}

/**
 * Resolve children for a folder item. Uses item.children if available,
 * otherwise reads from the filesystem using imagesDir.
 */
function resolveChildren(
  item: Pick<GroupUploadItem, "name" | "children">,
  group: Pick<GroupUploadResult, "parentFolder" | "category">,
  imagesDir?: string
): string[] {
  if (item.children && item.children.length > 0) {
    return item.children;
  }
  if (imagesDir) {
    const folderPath = path.join(
      path.resolve(imagesDir),
      group.parentFolder,
      group.category,
      item.name
    );
    if (fs.existsSync(folderPath)) {
      return fs.readdirSync(folderPath).filter(isImageFile).sort();
    }
  }
  return [];
}

type WriteMetadataParams = {
  absDir: string;
  name: string;
  description: string;
  image: string;
  imageCID: string;
  category: string;
  parentFolder: string;
  rarity: string;
};

function writeMetadataEntry(params: WriteMetadataParams): GroupMetadataResult {
  const { absDir, name, description, image, imageCID, category, parentFolder, rarity } =
    params;
  const nameHash = BigInt(keccak256(toUtf8Bytes(`${parentFolder}/${name}`))).toString();
  const fileName = `${nameHash}.json`;
  const filePath = path.join(absDir, fileName);

  const metadata: NFTMetadata = {
    name,
    description,
    image,
    attributes: [
      { trait_type: "category", value: category },
      { trait_type: "rarity", value: rarity },
      { trait_type: "image_type", value: parentFolder },
    ],
  };

  fs.writeFileSync(filePath, JSON.stringify(metadata, null, 2));
  console.log(`  Generated ${fileName}  (${name})`);

  return {
    name,
    nameHash,
    fileName,
    filePath,
    imageCID,
    category,
    parentFolder,
  };
}

export function generateMetadataFromGrouped(
  groupedResults: GroupedUploadResults,
  outputDir: string,
  imagesDir?: string
): GroupMetadataResult[] {
  const absDir = path.resolve(outputDir);
  fs.mkdirSync(absDir, { recursive: true });

  const rarityIndex = loadRarityIndex(imagesDir);
  const results: GroupMetadataResult[] = [];

  for (const group of groupedResults.groups) {
    for (const item of group.items) {
      if (item.type === "folder") {
        const children = resolveChildren(item, group, imagesDir);
        if (children.length === 0) {
          console.warn(`  [SKIP] ${item.name}: no children found`);
          continue;
        }

        const rarity = resolveRarity(
          rarityIndex,
          group.parentFolder,
          baseNameWithoutExt(item.name)
        );
        const description = `${group.category} ${item.name} ${group.parentFolder}`;

        for (const childFile of children) {
          const name = baseNameWithoutExt(childFile);
          results.push(
            writeMetadataEntry({
              absDir,
              name,
              description,
              image: `ipfs://${item.cid}/${childFile}`,
              imageCID: `${item.cid}/${childFile}`,
              category: group.category,
              parentFolder: group.parentFolder,
              rarity,
            })
          );
        }
      } else {
        const name = baseNameWithoutExt(item.name);
        results.push(
          writeMetadataEntry({
            absDir,
            name,
            description: `${group.category} ${item.name} ${group.parentFolder}`,
            image: `ipfs://${item.cid}`,
            imageCID: item.cid,
            category: group.category,
            parentFolder: group.parentFolder,
            rarity: resolveRarity(rarityIndex, group.parentFolder, name),
          })
        );
      }
    }
  }

  console.log(`✓ Generated ${results.length} metadata files in ${absDir}`);
  return results;
}
