import { Command } from "commander";
import { uploadImagesCommand } from "./commands/uploadImages";
import { generateMetadataCommand } from "./commands/generateMetadata";
import { uploadMetadataCommand } from "./commands/uploadMetadata";
import { setBaseUriCommand } from "./commands/setBaseUri";
import { mintTokensCommand } from "./commands/mintTokens";
import { syncDbCommand } from "./commands/syncDb";
import { pipelineCommand } from "./commands/pipeline";

const program = new Command();

program
  .name("openrun-nft-tools")
  .description(
    "Mass upload images to Pinata, generate ERC-1155 metadata, mint NFTs, and sync to MySQL"
  )
  .version("1.0.0");

program.addCommand(uploadImagesCommand);
program.addCommand(generateMetadataCommand);
program.addCommand(uploadMetadataCommand);
program.addCommand(setBaseUriCommand);
program.addCommand(mintTokensCommand);
program.addCommand(syncDbCommand);
program.addCommand(pipelineCommand);

program.parse();
