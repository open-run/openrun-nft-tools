import fs from "fs";
import path from "path";
import { keccak256, toUtf8Bytes } from "ethers";
import { NFTMetadata, GroupedUploadResults, GroupMetadataResult } from "../types";

const IMAGE_EXTENSIONS = [".png", ".jpg", ".jpeg", ".gif", ".svg", ".webp"];

function isImageFile(fileName: string): boolean {
  return IMAGE_EXTENSIONS.includes(path.extname(fileName).toLowerCase());
}

/**
 * Resolve children for a folder item. Uses item.children if available,
 * otherwise reads from the filesystem using imagesDir.
 */
function resolveChildren(
  item: { name: string; children?: string[] },
  group: { parentFolder: string; category: string },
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

export function generateMetadataFromGrouped(
  groupedResults: GroupedUploadResults,
  outputDir: string,
  imagesDir?: string
): GroupMetadataResult[] {
  const absDir = path.resolve(outputDir);
  fs.mkdirSync(absDir, { recursive: true });

  const results: GroupMetadataResult[] = [];

  for (const group of groupedResults.groups) {
    for (const item of group.items) {
      if (item.type === "folder") {
        const children = resolveChildren(item, group, imagesDir);

        if (children.length === 0) {
          console.warn(`  [SKIP] ${item.name}: no children found`);
          continue;
        }

        // Expand folder items: one metadata per child image file
        for (const childFile of children) {
          const name = path.basename(childFile, path.extname(childFile));
          const nameHash = BigInt(keccak256(toUtf8Bytes(name))).toString(); // uint256 decimal
          const fileName = `${nameHash}.json`;
          const filePath = path.join(absDir, fileName);

          const metadata: NFTMetadata = {
            name,
            description: `${group.category} 파츠입니다.`,
            image: `ipfs://${item.cid}/${childFile}`,
            attributes: [
              { trait_type: "category", value: group.category },
              { trait_type: "rarity", value: "common" },
            ],
          };

          fs.writeFileSync(filePath, JSON.stringify(metadata, null, 2));
          console.log(`  Generated ${fileName}  (${name})`);

          results.push({
            name,
            nameHash,
            fileName,
            filePath,
            imageCID: `${item.cid}/${childFile}`,
            category: group.category,
            parentFolder: group.parentFolder,
          });
        }
      } else {
        // Flat file items: one metadata per file
        const name = path.basename(item.name, path.extname(item.name));
        const nameHash = BigInt(keccak256(toUtf8Bytes(name))).toString(); // uint256 decimal
        const fileName = `${nameHash}.json`;
        const filePath = path.join(absDir, fileName);

        const metadata: NFTMetadata = {
          name,
          description: `${group.category} 파츠입니다.`,
          image: `ipfs://${item.cid}`,
          attributes: [
            { trait_type: "category", value: group.category },
            { trait_type: "rarity", value: "common" },
          ],
        };

        fs.writeFileSync(filePath, JSON.stringify(metadata, null, 2));
        console.log(`  Generated ${fileName}  (${name})`);

        results.push({
          name,
          nameHash,
          fileName,
          filePath,
          imageCID: item.cid,
          category: group.category,
          parentFolder: group.parentFolder,
        });
      }
    }
  }

  console.log(`✓ Generated ${results.length} metadata files in ${absDir}`);
  return results;
}
