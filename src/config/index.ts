import dotenv from "dotenv";
dotenv.config();

export const config = {
  // Pinata - Images account (avatars + thumbnails)
  pinataImagesJwt: process.env.PINATA_IMAGES_JWT || "",
  pinataImagesGateway: process.env.PINATA_IMAGES_GATEWAY || "",

  // Pinata - Metadata account (ERC-1155 metadata folder)
  pinataMetadataJwt: process.env.PINATA_METADATA_JWT || "",
  pinataMetadataGateway: process.env.PINATA_METADATA_GATEWAY || "",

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
