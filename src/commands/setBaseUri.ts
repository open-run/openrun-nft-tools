import { Command } from "commander";
import fs from "fs";
import path from "path";
import { setBaseURI } from "../services/contractService";
import { swarmBaseUri } from "../utils/swarmUrl";

export const setBaseUriCommand = new Command("set-base-uri")
  .description("Set the baseURI on the OpenRun contract")
  .option(
    "-r, --ref <ref>",
    "Metadata folder Swarm reference (reads from output/metadata-ref.txt if omitted)"
  )
  .action(async (opts) => {
    let ref = opts.ref;

    if (!ref) {
      const refPath = path.join("./output", "metadata-ref.txt");
      if (!fs.existsSync(refPath)) {
        console.error("No reference provided and output/metadata-ref.txt not found.");
        console.error("Run 'upload-metadata' first or pass --ref.");
        process.exit(1);
      }
      ref = fs.readFileSync(refPath, "utf-8").trim();
    }

    const baseURI = swarmBaseUri(ref);

    console.log(`\nSetting baseURI to ${baseURI}`);
    const txHash = await setBaseURI(baseURI);
    console.log(`\nDone. TX: ${txHash}`);
  });
