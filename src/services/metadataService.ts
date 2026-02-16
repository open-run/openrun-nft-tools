import fs from "fs";
import path from "path";
import { config } from "../config";
import { UploadResult, NFTMetadata, MetadataGenerationResult } from "../types";

export interface GenerateMetadataOptions {
  startTokenId?: number;
  baseName?: string;
  baseDescription?: string;
  attributes?: { trait_type: string; value: string | number }[];
}

export function generateMetadata(
  uploadResults: UploadResult[],
  outputDir: string,
  options: GenerateMetadataOptions = {}
): MetadataGenerationResult[] {
  const {
    startTokenId = 1,
    baseName = config.metadataBaseName,
    baseDescription = config.metadataBaseDescription,
    attributes,
  } = options;

  const absDir = path.resolve(outputDir);
  fs.mkdirSync(absDir, { recursive: true });

  const results: MetadataGenerationResult[] = [];

  for (let i = 0; i < uploadResults.length; i++) {
    const upload = uploadResults[i];
    const tokenId = startTokenId + i;
    const fileName = `${tokenId}.json`;
    const filePath = path.join(absDir, fileName);

    const metadata: NFTMetadata = {
      name: `${baseName} #${tokenId}`,
      description: baseDescription,
      image: `ipfs://${upload.cid}`,
    };

    if (attributes) {
      metadata.attributes = attributes;
    }

    fs.writeFileSync(filePath, JSON.stringify(metadata, null, 2));
    console.log(`  Generated ${fileName} (image: ${upload.cid})`);

    results.push({
      tokenId,
      filePath,
      fileName,
      imageCID: upload.cid,
    });
  }

  console.log(`✓ Generated ${results.length} metadata files in ${absDir}`);
  return results;
}
