import dotenv from "dotenv";
dotenv.config();

export const config = {
  // Swarm (Bee node + postage stamp + public gateway)
  swarmBeeApiUrl: process.env.SWARM_BEE_API_URL || "http://localhost:1633",
  swarmStampBatchId: process.env.SWARM_STAMP_BATCH_ID || "",
  swarmGatewayUrl: (
    process.env.SWARM_GATEWAY_URL || "https://api.gateway.ethswarm.org"
  ).replace(/\/+$/, ""),

  // Blockchain
  rpcUrl: process.env.RPC_URL || "https://public.sepolia.rpc.status.network",
  privateKey: process.env.PRIVATE_KEY || "",
  contractAddress: process.env.CONTRACT_ADDRESS || "",

  // MySQL
  dbHost: process.env.DB_HOST || "localhost",
  dbPort: parseInt(process.env.DB_PORT || "3306", 10),
  dbUser: process.env.DB_USER || "root",
  dbPassword: process.env.DB_PASSWORD || "",
  dbName: process.env.DB_NAME || "",

  // Metadata defaults
  metadataBaseName: process.env.METADATA_BASE_NAME || "OpenRun",
  metadataBaseDescription:
    process.env.METADATA_BASE_DESCRIPTION ||
    "OpenRun challenge completion NFT",

  // Images
  imagesDir: process.env.IMAGES_DIR || "./images",
};
