import { Command } from "commander";
import {
  mintToken,
  mintBatchTokens,
} from "../services/contractService";

export const mintTokensCommand = new Command("mint-tokens")
  .description("Mint NFT tokens on the OpenRun contract")
  .requiredOption("-t, --to <address>", "Recipient wallet address")
  .requiredOption(
    "-r, --range <start-end>",
    "Token ID range, e.g. 1-10"
  )
  .option("-a, --amount <number>", "Amount per token", "1")
  .action(async (opts) => {
    const [startStr, endStr] = opts.range.split("-");
    const start = parseInt(startStr, 10);
    const end = parseInt(endStr, 10);
    const amount = parseInt(opts.amount, 10);

    if (isNaN(start) || isNaN(end) || start > end) {
      console.error("Invalid range. Use format: start-end (e.g. 1-10)");
      process.exit(1);
    }

    const tokenIds = Array.from(
      { length: end - start + 1 },
      (_, i) => start + i
    );
    const amounts = tokenIds.map(() => amount);

    console.log(
      `\nMinting tokens ${start}-${end} (amount: ${amount} each) to ${opts.to}...\n`
    );

    if (tokenIds.length === 1) {
      const txHash = await mintToken(opts.to, tokenIds[0], amount);
      console.log(`\nDone. TX: ${txHash}`);
    } else {
      const txHash = await mintBatchTokens(opts.to, tokenIds, amounts);
      console.log(`\nDone. TX: ${txHash}`);
    }
  });
