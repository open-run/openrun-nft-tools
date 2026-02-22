import { Command } from "commander";
import fs from "fs";
import path from "path";
import { config } from "../config";
import { uploadImagesGrouped } from "../services/pinataService";

const OUTPUT_DIR = "./output";

export const uploadImagesCommand = new Command("upload-images")
  .description("Upload images from a directory to Pinata IPFS (grouped by parent/category)")
  .option("-d, --dir <path>", "Images directory", config.imagesDir)
  .action(async (opts) => {
    fs.mkdirSync(OUTPUT_DIR, { recursive: true });

    console.log(`\nUploading images from: ${opts.dir}\n`);
    const results = await uploadImagesGrouped(opts.dir);

    const outputPath = path.join(OUTPUT_DIR, "grouped-upload-results.json");
    fs.writeFileSync(outputPath, JSON.stringify(results, null, 2));

    console.log(`\nResults saved to ${outputPath}`);
    console.log(`\nSummary:`);
    console.log(`  Total groups: ${results.totalGroups}`);
    console.log(`  Total items:  ${results.totalItems}`);
    for (const group of results.groups) {
      const files = group.items.filter((i) => i.type === "file").length;
      const folders = group.items.filter((i) => i.type === "folder").length;
      const parts = [];
      if (files > 0) parts.push(`${files} file(s)`);
      if (folders > 0) parts.push(`${folders} folder(s)`);
      console.log(`  ${group.groupName}: ${parts.join(", ")}`);
    }
  });
