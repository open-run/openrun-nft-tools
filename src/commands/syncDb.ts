import { Command } from "commander";
import fs from "fs";
import path from "path";
import { config } from "../config";
import { ensureTable, insertBatchNFTs, closePool } from "../services/dbService";
import { NFTRecord, MetadataGenerationResult } from "../types";

const OUTPUT_DIR = "./output";

export const syncDbCommand = new Command("sync-db")
  .description("Sync NFT data to the TB_NFTS MySQL table")
  .option("--tx-hash <hash>", "Transaction hash from minting")
  .option("--minted-to <address>", "Address tokens were minted to")
  .action(async (opts) => {
    const metadataResultsPath = path.join(OUTPUT_DIR, "metadata-results.json");
    const metadataCIDPath = path.join(OUTPUT_DIR, "metadata-cid.txt");

    if (!fs.existsSync(metadataResultsPath)) {
      console.error("Missing output files. Run upload-images and generate-metadata first.");
      process.exit(1);
    }

    const metadataResults: MetadataGenerationResult[] = JSON.parse(
      fs.readFileSync(metadataResultsPath, "utf-8")
    );
    const metadataCID = fs.existsSync(metadataCIDPath)
      ? fs.readFileSync(metadataCIDPath, "utf-8").trim()
      : "";

    const records: NFTRecord[] = metadataResults.map((m) => ({
      tokenId: m.tokenId,
      name: `${config.metadataBaseName} #${m.tokenId}`,
      description: config.metadataBaseDescription,
      imageCID: m.imageCID,
      metadataCID,
      contractAddress: config.contractAddress,
      txHash: opts.txHash || undefined,
      mintedTo: opts.mintedTo || undefined,
    }));

    console.log(`\nSyncing ${records.length} records to TB_NFTS...\n`);

    try {
      await ensureTable();
      await insertBatchNFTs(records);
      console.log("\nDone.");
    } finally {
      await closePool();
    }
  });
