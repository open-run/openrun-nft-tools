import { Command } from "commander";
import fs from "fs";
import { uploadMetadataFolder } from "../services/swarmService";

const OUTPUT_DIR = "./output";
const METADATA_DIR = "./output/metadata";

export const uploadMetadataCommand = new Command("upload-metadata")
  .description("Upload the generated metadata folder to Swarm")
  .option("--dir <path>", "Metadata directory to upload", METADATA_DIR)
  .action(async (opts) => {
    if (!fs.existsSync(opts.dir)) {
      console.error(`Metadata directory not found: ${opts.dir}`);
      console.error("Run 'generate-metadata' first.");
      process.exit(1);
    }

    console.log(`\nUploading metadata folder to Swarm: ${opts.dir}\n`);
    const metadataRef = await uploadMetadataFolder(opts.dir);

    const refPath = `${OUTPUT_DIR}/metadata-ref.txt`;
    fs.writeFileSync(refPath, metadataRef);
    console.log(`\nMetadata reference: ${metadataRef}`);
    console.log(`Saved to ${refPath}`);
  });
