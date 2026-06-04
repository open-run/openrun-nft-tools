import fs from "fs";
import path from "path";
import { keccak256, toUtf8Bytes } from "ethers";
import { NFTMetadata, GroupedUploadResults, GroupMetadataResult } from "../types";
import { loadRarityIndex, resolveRarity } from "../utils/rarityIndex";
import { swarmBzzUrl } from "../utils/swarmUrl";

function baseNameWithoutExt(fileName: string): string {
  return path.basename(fileName, path.extname(fileName));
}

type WriteMetadataParams = {
  absDir: string;
  name: string;
  description: string;
  image: string;
  imageRef: string;
  category: string;
  parentFolder: string;
  rarity: string;
};

function writeMetadataEntry(params: WriteMetadataParams): GroupMetadataResult {
  const { absDir, name, description, image, imageRef, category, parentFolder, rarity } =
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
    imageRef,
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
      const name = baseNameWithoutExt(item.name);
      // rarity.json may key the file's base name or its subfolder name
      const rarityKeys = [name];
      if (item.dir) rarityKeys.push(item.dir.split(path.sep)[0]);

      results.push(
        writeMetadataEntry({
          absDir,
          name,
          description: `${group.category} ${item.name} ${group.parentFolder}`,
          image: swarmBzzUrl(item.ref),
          imageRef: item.ref,
          category: group.category,
          parentFolder: group.parentFolder,
          rarity: resolveRarity(rarityIndex, group.parentFolder, rarityKeys),
        })
      );
    }
  }

  console.log(`✓ Generated ${results.length} metadata files in ${absDir}`);
  return results;
}
