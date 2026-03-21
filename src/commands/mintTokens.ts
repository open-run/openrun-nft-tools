import { Command } from "commander";
import fs from "fs";
import path from "path";
import { ethers } from "ethers";
import { mintToken, mintBatchTokens } from "../services/contractService";
import { GroupMetadataResult } from "../types";

const OUTPUT_DIR = "./output";

export const mintTokensCommand = new Command("mint-tokens")
  .description("Mint NFT tokens on the OpenRun contract")
  .requiredOption("-t, --to <address>", "Recipient wallet address")
  .option(
    "--token-ids <hex,...>",
    "Comma-separated hex token IDs to mint (default: all from metadata-results.json)"
  )
  .option("-a, --amount <number>", "Amount per token", "1")
  .action(async (opts) => {
    const amount = parseInt(opts.amount, 10);
    let tokenIds: bigint[];

    if (opts.tokenIds) {
      // Manual hex token IDs provided
      tokenIds = opts.tokenIds.split(",").map((hex: string) => {
        const trimmed = hex.trim();
        return BigInt(trimmed.startsWith("0x") ? trimmed : "0x" + trimmed);
      });
    } else {
      // Default: read all token IDs from metadata-results.json
      const metadataResultsPath = path.join(OUTPUT_DIR, "metadata-results.json");
      if (!fs.existsSync(metadataResultsPath)) {
        console.error("No --token-ids provided and metadata-results.json not found.");
        console.error("Run 'generate-metadata' first or pass --token-ids.");
        process.exit(1);
      }

      const metadataResults: GroupMetadataResult[] = JSON.parse(
        fs.readFileSync(metadataResultsPath, "utf-8")
      );
      tokenIds = metadataResults.map((m) => BigInt(m.nameHash));
    }

    const amounts = tokenIds.map(() => amount);

    console.log(`\nMinting ${tokenIds.length} token(s) (amount: ${amount} each) to ${opts.to}...\n`);

    let mintOutcome: { txHash: string; tokenIds: bigint[] };
    if (tokenIds.length === 1) {
      mintOutcome = await mintToken(opts.to, tokenIds[0], amount);
    } else {
      mintOutcome = await mintBatchTokens(opts.to, tokenIds, amounts);
    }

    console.log(`\nDone. TX: ${mintOutcome.txHash}`);

    // Save mint result for sync-db to pick up
    fs.mkdirSync(OUTPUT_DIR, { recursive: true });
    const mintResult = {
      txHash: mintOutcome.txHash,
      mintedTo: opts.to,
      tokenCount: mintOutcome.tokenIds.length,
      amount,
      tokenIds: mintOutcome.tokenIds.map((id) => ethers.toBeHex(id, 32)),
    };
    const mintResultPath = path.join(OUTPUT_DIR, "mint-result.json");
    fs.writeFileSync(mintResultPath, JSON.stringify(mintResult, null, 2));
    console.log(`Mint result saved to ${mintResultPath}`);
  });
