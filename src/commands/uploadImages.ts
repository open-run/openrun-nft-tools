import { Command } from "commander";
import fs from "fs";
import path from "path";
import { config } from "../config";
import { uploadImages } from "../services/pinataService";

const OUTPUT_DIR = "./output";

export const uploadImagesCommand = new Command("upload-images")
  .description("Upload images from a directory to Pinata IPFS")
  .option("-d, --dir <path>", "Images directory", config.imagesDir)
  .action(async (opts) => {
    fs.mkdirSync(OUTPUT_DIR, { recursive: true });

    console.log(`\nUploading images from: ${opts.dir}\n`);
    const results = await uploadImages(opts.dir);

    const outputPath = path.join(OUTPUT_DIR, "upload-results.json");
    fs.writeFileSync(outputPath, JSON.stringify(results, null, 2));
    console.log(`\nResults saved to ${outputPath}`);
    console.log(`Uploaded ${results.length} images.`);
  });
