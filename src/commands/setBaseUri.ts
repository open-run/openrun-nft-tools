import { Command } from "commander";
import fs from "fs";
import path from "path";
import { setBaseURI } from "../services/contractService";

export const setBaseUriCommand = new Command("set-base-uri")
  .description("Set the baseURI on the OpenRun contract")
  .option("-c, --cid <cid>", "Metadata folder CID (reads from output/metadata-cid.txt if omitted)")
  .option("--gateway", "Use HTTPS gateway URL instead of ipfs:// protocol", false)
  .action(async (opts) => {
    let cid = opts.cid;

    if (!cid) {
      const cidPath = path.join("./output", "metadata-cid.txt");
      if (!fs.existsSync(cidPath)) {
        console.error("No CID provided and output/metadata-cid.txt not found.");
        console.error("Run 'generate-metadata' first or pass --cid.");
        process.exit(1);
      }
      cid = fs.readFileSync(cidPath, "utf-8").trim();
    }

    const baseURI = opts.gateway
      ? `https://gateway.pinata.cloud/ipfs/${cid}/`
      : `ipfs://${cid}/`;

    console.log(`\nSetting baseURI on contract...`);
    const txHash = await setBaseURI(baseURI);
    console.log(`\nDone. TX: ${txHash}`);
  });
