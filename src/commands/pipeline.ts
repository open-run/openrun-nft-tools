import { Command } from "commander";
import fs from "fs";
import path from "path";
import { config } from "../config";
import { uploadImages, uploadMetadataFolder } from "../services/pinataService";
import { generateMetadata } from "../services/metadataService";
import { setBaseURI, mintBatchTokens } from "../services/contractService";
import { ensureTable, insertBatchNFTs, closePool } from "../services/dbService";
import { NFTRecord, PipelineResult } from "../types";

const OUTPUT_DIR = "./output";
const METADATA_DIR = "./output/metadata";

export const pipelineCommand = new Command("pipeline")
  .description(
    "Run full pipeline: upload images → generate metadata → set baseURI → mint → sync DB"
  )
  .option("-d, --dir <path>", "Images directory", config.imagesDir)
  .requiredOption("-t, --to <address>", "Recipient wallet address")
  .option("-a, --amount <number>", "Amount per token", "1")
  .option("-s, --start-id <number>", "Starting token ID", "1")
  .option("--skip-mint", "Skip minting step")
  .option("--skip-db", "Skip database sync step")
  .option("--skip-base-uri", "Skip setting baseURI (if already set)")
  .action(async (opts) => {
    const amount = parseInt(opts.amount, 10);
    const startId = parseInt(opts.startId, 10);

    if (isNaN(amount) || amount <= 0) {
      console.error("Invalid amount. Must be a positive integer.");
      process.exit(1);
    }
    if (isNaN(startId) || startId < 0) {
      console.error("Invalid start-id. Must be a non-negative integer.");
      process.exit(1);
    }

    fs.mkdirSync(OUTPUT_DIR, { recursive: true });

    // Step 1: Upload images
    console.log("\n═══ Step 1: Upload Images to Pinata ═══\n");
    const uploadResults = await uploadImages(opts.dir);
    fs.writeFileSync(
      path.join(OUTPUT_DIR, "upload-results.json"),
      JSON.stringify(uploadResults, null, 2)
    );

    // Step 2: Generate metadata
    console.log("\n═══ Step 2: Generate Metadata ═══\n");
    const metadataResults = generateMetadata(uploadResults, METADATA_DIR, {
      startTokenId: startId,
    });
    fs.writeFileSync(
      path.join(OUTPUT_DIR, "metadata-results.json"),
      JSON.stringify(metadataResults, null, 2)
    );

    // Step 3: Upload metadata folder
    console.log("\n═══ Step 3: Upload Metadata Folder ═══\n");
    const metadataCID = await uploadMetadataFolder(METADATA_DIR);
    fs.writeFileSync(path.join(OUTPUT_DIR, "metadata-cid.txt"), metadataCID);

    // Step 4: Set baseURI
    let baseURI = `ipfs://${metadataCID}/`;
    if (!opts.skipBaseUri) {
      console.log("\n═══ Step 4: Set Base URI ═══\n");
      await setBaseURI(baseURI);
    } else {
      console.log("\n═══ Step 4: Set Base URI (skipped) ═══\n");
    }

    // Step 5: Mint tokens
    let mintTxHash: string | undefined;
    const tokenIds = metadataResults.map((m) => m.tokenId);
    const amounts = tokenIds.map(() => amount);

    if (!opts.skipMint) {
      console.log("\n═══ Step 5: Mint Tokens ═══\n");
      mintTxHash = await mintBatchTokens(opts.to, tokenIds, amounts);
    } else {
      console.log("\n═══ Step 5: Mint Tokens (skipped) ═══\n");
    }

    // Step 6: Sync to DB
    let dbRecords = 0;
    if (!opts.skipDb) {
      console.log("\n═══ Step 6: Sync to Database ═══\n");
      try {
        await ensureTable();
        const records: NFTRecord[] = metadataResults.map((m) => ({
          tokenId: m.tokenId,
          name: `${config.metadataBaseName} #${m.tokenId}`,
          description: config.metadataBaseDescription,
          imageCID: m.imageCID,
          metadataCID,
          contractAddress: config.contractAddress,
          txHash: mintTxHash,
          mintedTo: opts.to,
        }));
        dbRecords = await insertBatchNFTs(records);
      } finally {
        await closePool();
      }
    } else {
      console.log("\n═══ Step 6: Sync to Database (skipped) ═══\n");
    }

    // Summary
    const result: PipelineResult = {
      uploadedImages: uploadResults,
      metadataCID,
      baseURI,
      mintTxHash,
      dbRecords,
    };
    fs.writeFileSync(
      path.join(OUTPUT_DIR, "pipeline-result.json"),
      JSON.stringify(result, null, 2)
    );

    console.log("\n═══ Pipeline Complete ═══");
    console.log(`  Images uploaded: ${uploadResults.length}`);
    console.log(`  Metadata CID: ${metadataCID}`);
    console.log(`  Base URI: ${baseURI}`);
    console.log(`  Mint TX: ${mintTxHash || "skipped"}`);
    console.log(`  DB records: ${dbRecords}`);
    console.log(`  Full results: ${path.join(OUTPUT_DIR, "pipeline-result.json")}\n`);
  });
