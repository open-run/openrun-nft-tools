import { Command } from "commander";
import fs from "fs";
import path from "path";
import { config } from "../config";
import { generateMetadataFromGrouped } from "../services/metadataService";
import { GroupedUploadResults } from "../types";

const OUTPUT_DIR = "./output";
const METADATA_DIR = "./output/metadata";

function isValidGroupedUploadResults(
  value: unknown
): value is GroupedUploadResults {
  if (!value || typeof value !== "object") {
    return false;
  }

  const groups = (value as { groups?: unknown }).groups;
  if (!Array.isArray(groups)) {
    return false;
  }

  for (const group of groups) {
    if (!group || typeof group !== "object") {
      return false;
    }

    const items = (group as { items?: unknown }).items;
    if (!Array.isArray(items)) {
      return false;
    }

    for (const item of items) {
      if (!item || typeof item !== "object") {
        return false;
      }
      // Reject stale pre-Swarm result files (items keyed `cid`, not `ref`),
      // which would otherwise silently produce ".../bzz/undefined" images.
      const { name, ref } = item as { name?: unknown; ref?: unknown };
      if (typeof name !== "string" || typeof ref !== "string") {
        return false;
      }
    }
  }

  return true;
}

export const generateMetadataCommand = new Command("generate-metadata")
  .description("Generate ERC-1155 metadata JSONs from grouped upload results")
  .option(
    "-i, --input <path>",
    "Grouped upload results JSON file",
    path.join(OUTPUT_DIR, "grouped-upload-results.json")
  )
  .action(async (opts) => {
    const inputPath = path.resolve(opts.input);
    if (!fs.existsSync(inputPath)) {
      console.error(`Grouped upload results not found: ${inputPath}`);
      console.error("Run 'upload-images' first.");
      process.exit(1);
    }

    const parsed: unknown = JSON.parse(fs.readFileSync(inputPath, "utf-8"));
    if (!isValidGroupedUploadResults(parsed)) {
      console.error("Invalid grouped upload results format in input JSON.");
      console.error(
        "The file may have been produced by an older version — re-run 'upload-images'."
      );
      process.exit(1);
    }

    const groupedResults = parsed;

    const totalItems = groupedResults.groups.reduce(
      (sum, g) => sum + g.items.length,
      0
    );
    console.log(
      `\nGenerating metadata for ${totalItems} items across ${groupedResults.groups.length} groups...\n`
    );

    const metadataResults = generateMetadataFromGrouped(
      groupedResults,
      METADATA_DIR,
      config.imagesDir
    );

    const metadataResultsPath = path.join(OUTPUT_DIR, "metadata-results.json");
    fs.writeFileSync(
      metadataResultsPath,
      JSON.stringify(metadataResults, null, 2)
    );
    console.log(`\nSaved metadata results to ${metadataResultsPath}`);
    console.log(
      "Review the generated JSONs in ./output/metadata/, then run 'upload-metadata'."
    );
  });
