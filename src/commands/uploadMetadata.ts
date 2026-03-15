import { Command } from "commander";
import fs from "fs";
import { uploadMetadataFolder } from "../services/pinataService";

const OUTPUT_DIR = "./output";
const METADATA_DIR = "./output/metadata";

export const uploadMetadataCommand = new Command("upload-metadata")
  .description("Upload the generated metadata folder to Pinata IPFS")
  .option("--dir <path>", "Metadata directory to upload", METADATA_DIR)
  .action(async (opts) => {
    if (!fs.existsSync(opts.dir)) {
      console.error(`Metadata directory not found: ${opts.dir}`);
      console.error("Run 'generate-metadata' first.");
      process.exit(1);
    }

    console.log(`\nUploading metadata folder to Pinata: ${opts.dir}\n`);
    const metadataCID = await uploadMetadataFolder(opts.dir);

    const cidPath = `${OUTPUT_DIR}/metadata-cid.txt`;
    fs.writeFileSync(cidPath, metadataCID);
    console.log(`\nMetadata CID: ${metadataCID}`);
    console.log(`Saved to ${cidPath}`);
  });
