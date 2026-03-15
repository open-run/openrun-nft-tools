import fs from "fs";
import path from "path";
import { createHash } from "crypto";
import { NFTMetadata, GroupedUploadResults, GroupMetadataResult } from "../types";

export function generateMetadataFromGrouped(
  groupedResults: GroupedUploadResults,
  outputDir: string
): GroupMetadataResult[] {
  const absDir = path.resolve(outputDir);
  fs.mkdirSync(absDir, { recursive: true });

  const results: GroupMetadataResult[] = [];

  for (const group of groupedResults.groups) {
    for (const item of group.items) {
      const name =
        item.type === "file"
          ? path.basename(item.name, path.extname(item.name))
          : item.name;

      const nameHash = createHash("sha3-256").update(name).digest("hex");
      const fileName = `${nameHash}.json`;
      const filePath = path.join(absDir, fileName);

      const metadata: NFTMetadata = {
        name,
        description: `${group.category} 파츠입니다.`,
        image: `ipfs://${item.cid}/`,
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

  console.log(`✓ Generated ${results.length} metadata files in ${absDir}`);
  return results;
}
