import { Command } from "commander";
import fs from "fs";
import path from "path";
import { ensureTable, insertBatchNFTs, closePool } from "../services/dbService";
import { GroupMetadataResult } from "../types";
import { mergeMetadataToRecords } from "../utils/mergeRecords";

const OUTPUT_DIR = "./output";

export const syncDbCommand = new Command("sync-db")
  .description("Sync NFT data to the TB_NFTS MySQL table")
  .action(async () => {
    const metadataResultsPath = path.join(OUTPUT_DIR, "metadata-results.json");

    if (!fs.existsSync(metadataResultsPath)) {
      console.error("Missing output files. Run upload-images and generate-metadata first.");
      process.exit(1);
    }

    const metadataResults: GroupMetadataResult[] = JSON.parse(
      fs.readFileSync(metadataResultsPath, "utf-8")
    );

    const records = mergeMetadataToRecords(metadataResults);

    console.log(`\nMerged ${metadataResults.length} entries into ${records.length} records.`);
    console.log(`\nSyncing ${records.length} records to TB_NFTS...\n`);

    try {
      await ensureTable();
      await insertBatchNFTs(records);
      console.log("\nDone.");
    } finally {
      await closePool();
    }
  });
