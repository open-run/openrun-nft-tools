import { Command } from "commander";
import fs from "fs";
import path from "path";
import { ethers } from "ethers";
import { config } from "../config";
import { uploadImagesGrouped, uploadMetadataFolder } from "../services/swarmService";
import { generateMetadataFromGrouped } from "../services/metadataService";
import { setBaseURI, mintBatchTokens } from "../services/contractService";
import { ensureTable, insertBatchNfts, closePool } from "../services/dbService";
import { GroupedUploadResults, GroupMetadataResult } from "../types";

import { confirm } from "../utils/confirm";
import { mergeMetadataToRecords } from "../utils/mergeRecords";
import { swarmBaseUri } from "../utils/swarmUrl";

const OUTPUT_DIR = "./output";
const METADATA_DIR = "./output/metadata";

export const pipelineCommand = new Command("pipeline")
  .description(
    "Run full pipeline: upload images → generate metadata → upload metadata → set baseURI → mint → sync DB"
  )
  .option("-d, --dir <path>", "Images directory", config.imagesDir)
  .requiredOption("-t, --to <address>", "Recipient wallet address for minting")
  .option("-a, --amount <number>", "Amount per token for minting", "1")
  .option("--skip-db", "Skip database sync step")
  .option("--skip-base-uri", "Skip setting baseURI (if already set)")
  .option("--skip-mint", "Skip minting step")
  .action(async (opts) => {
    fs.mkdirSync(OUTPUT_DIR, { recursive: true });

    // Step 1: Upload images (grouped)
    console.log("\n═══ Step 1: Upload Images to Swarm (grouped) ═══\n");
    const uploadResults: GroupedUploadResults = await uploadImagesGrouped(opts.dir);
    const uploadOutputPath = path.join(OUTPUT_DIR, "grouped-upload-results.json");
    fs.writeFileSync(uploadOutputPath, JSON.stringify(uploadResults, null, 2));
    console.log(`\nResults saved to ${uploadOutputPath}`);
    console.log(`  Total groups: ${uploadResults.totalGroups}`);
    console.log(`  Total items:  ${uploadResults.totalItems}`);

    if (!(await confirm("\nProceed to metadata generation?"))) {
      console.log("Pipeline stopped after image upload.");
      return;
    }

    // Step 2: Generate metadata
    console.log("\n═══ Step 2: Generate Metadata ═══\n");
    const metadataResults: GroupMetadataResult[] = generateMetadataFromGrouped(
      uploadResults,
      METADATA_DIR,
      opts.dir
    );
    const metadataResultsPath = path.join(OUTPUT_DIR, "metadata-results.json");
    fs.writeFileSync(metadataResultsPath, JSON.stringify(metadataResults, null, 2));
    console.log(`\nSaved metadata results to ${metadataResultsPath}`);
    console.log("Review the generated JSONs in ./output/metadata/ before proceeding.");

    if (!(await confirm("\nMetadata looks correct? Proceed to upload metadata folder?"))) {
      console.log("Pipeline stopped after metadata generation. Review and re-run when ready.");
      return;
    }

    // Step 3: Upload metadata folder
    console.log("\n═══ Step 3: Upload Metadata Folder ═══\n");
    const metadataRef = await uploadMetadataFolder(METADATA_DIR);
    fs.writeFileSync(path.join(OUTPUT_DIR, "metadata-ref.txt"), metadataRef);
    console.log(`\nMetadata reference: ${metadataRef}`);

    // Step 4: Set baseURI
    const baseURI = swarmBaseUri(metadataRef);
    if (!opts.skipBaseUri) {
      if (!(await confirm(`\nSet baseURI to ${baseURI}?`))) {
        console.log("Pipeline stopped before setting baseURI.");
        return;
      }
      console.log("\n═══ Step 4: Set Base URI ═══\n");
      await setBaseURI(baseURI);
    } else {
      console.log("\n═══ Step 4: Set Base URI (skipped) ═══\n");
    }

    // Step 5: Mint tokens
    let mintTxHash: string | undefined;
    const tokenIds = metadataResults.map((m) => BigInt(m.nameHash));
    const mintAmount = parseInt(opts.amount, 10);
    if (!opts.skipMint) {
      console.log(`\nWill mint ${tokenIds.length} token(s) (amount: ${mintAmount} each) to ${opts.to}`);
      if (!(await confirm("Send minting transaction?"))) {
        console.log("Pipeline stopped before minting.");
        return;
      }
      console.log("\n═══ Step 5: Mint Tokens ═══\n");
      const amounts = tokenIds.map(() => mintAmount);
      const mintOutcome = await mintBatchTokens(opts.to, tokenIds, amounts);
      mintTxHash = mintOutcome.txHash;

      // Save mint result
      const mintResult = {
        txHash: mintOutcome.txHash,
        mintedTo: opts.to,
        tokenCount: mintOutcome.tokenIds.length,
        amount: mintAmount,
        tokenIds: mintOutcome.tokenIds.map((id) => ethers.toBeHex(id, 32)),
      };
      fs.writeFileSync(
        path.join(OUTPUT_DIR, "mint-result.json"),
        JSON.stringify(mintResult, null, 2)
      );
    } else {
      console.log("\n═══ Step 5: Mint Tokens (skipped) ═══\n");
    }

    // Step 6: Sync to DB
    let dbRecords = 0;
    if (!opts.skipDb) {
      if (!(await confirm("\nSync NFT records to database?"))) {
        console.log("Pipeline stopped before DB sync.");
        return;
      }
      console.log("\n═══ Step 6: Sync to Database ═══\n");
      try {
        await ensureTable();
        const records = mergeMetadataToRecords(metadataResults);
        dbRecords = await insertBatchNfts(records);
      } finally {
        await closePool();
      }
    } else {
      console.log("\n═══ Step 6: Sync to Database (skipped) ═══\n");
    }

    // Summary
    console.log("\n═══ Pipeline Complete ═══");
    console.log(`  Groups uploaded: ${uploadResults.totalGroups}`);
    console.log(`  Items uploaded:  ${uploadResults.totalItems}`);
    console.log(`  Metadata files:  ${metadataResults.length}`);
    console.log(`  Metadata ref:    ${metadataRef}`);
    console.log(`  Base URI:        ${baseURI}`);
    if (mintTxHash) console.log(`  Mint TX:         ${mintTxHash}`);
    console.log(`  DB records:      ${dbRecords}`);
    console.log(`  Full results:    ${path.join(OUTPUT_DIR, "grouped-upload-results.json")}\n`);
  });
