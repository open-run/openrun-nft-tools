import { Command } from "commander";
import fs from "fs";
import path from "path";
import { generateMetadata } from "../services/metadataService";
import { uploadMetadataFolder } from "../services/pinataService";
import { UploadResult } from "../types";

const OUTPUT_DIR = "./output";
const METADATA_DIR = "./output/metadata";

export const generateMetadataCommand = new Command("generate-metadata")
  .description(
    "Generate ERC-1155 metadata from upload results and upload to Pinata"
  )
  .option(
    "-i, --input <path>",
    "Upload results JSON file",
    path.join(OUTPUT_DIR, "upload-results.json")
  )
  .option("-s, --start-id <number>", "Starting token ID", "1")
  .option("--skip-upload", "Skip uploading metadata folder to Pinata")
  .action(async (opts) => {
    const inputPath = path.resolve(opts.input);
    if (!fs.existsSync(inputPath)) {
      console.error(`Upload results not found: ${inputPath}`);
      console.error("Run 'upload-images' first.");
      process.exit(1);
    }

    const uploadResults: UploadResult[] = JSON.parse(
      fs.readFileSync(inputPath, "utf-8")
    );

    console.log(`\nGenerating metadata for ${uploadResults.length} tokens...\n`);
    const metadataResults = generateMetadata(uploadResults, METADATA_DIR, {
      startTokenId: parseInt(opts.startId, 10),
    });

    const metadataResultsPath = path.join(OUTPUT_DIR, "metadata-results.json");
    fs.writeFileSync(
      metadataResultsPath,
      JSON.stringify(metadataResults, null, 2)
    );

    if (!opts.skipUpload) {
      console.log("\nUploading metadata folder to Pinata...\n");
      const metadataCID = await uploadMetadataFolder(METADATA_DIR);

      const cidPath = path.join(OUTPUT_DIR, "metadata-cid.txt");
      fs.writeFileSync(cidPath, metadataCID);
      console.log(`\nMetadata CID: ${metadataCID}`);
      console.log(`Saved to ${cidPath}`);
    }
  });
