# OpenRun NFT Tools

## Project Overview
CLI toolset for mass-uploading images to Pinata IPFS, generating ERC-1155 metadata, minting NFTs on the OpenRun contract, and syncing NFT data to MySQL.

## Tech Stack
- **Language**: TypeScript (Node.js)
- **Pinata**: SDK v1.5+ for individual uploads, REST API v1 for folder uploads
- **Blockchain**: ethers.js v6 for OpenRun ERC-1155 contract interaction
- **Database**: mysql2/promise for MySQL (TB_NFTS table)
- **CLI**: Commander.js
- **Testing**: Vitest

## Build & Run Commands
```bash
# Install dependencies
npm install

# Type check
npx tsc --noEmit

# Build
npm run build

# Run individual commands
npm run upload-images        # Upload images from IMAGES_DIR to Pinata
npm run generate-metadata    # Generate ERC-1155 metadata JSONs
npm run upload-metadata      # Upload metadata folder to Pinata IPFS
npm run set-base-uri         # Set baseURI on the OpenRun contract
npm run mint-tokens          # Mint tokens on the OpenRun contract
npm run sync-db              # Sync NFT records to TB_NFTS MySQL table

# Run full pipeline
npm run pipeline -- --to <address> --dir ./images

# Run tests
npm test

# Run a single test file
npx vitest run src/utils/mergeRecords.test.ts
```

## Project Structure
```
src/
  config/index.ts       - Environment configuration
  types/index.ts        - TypeScript interfaces
  services/
    pinataService.ts    - Pinata IPFS upload (images + metadata folder)
    metadataService.ts  - ERC-1155 metadata JSON generation
    contractService.ts  - OpenRun contract interaction (ethers.js)
    dbService.ts        - MySQL TB_NFTS CRUD operations
  utils/
    mergeRecords.ts     - Merge avatar/thumbnail metadata into NFTRecords
  commands/
    uploadImages.ts     - CLI: upload images
    generateMetadata.ts - CLI: generate + upload metadata
    uploadMetadata.ts   - CLI: upload metadata folder to Pinata
    setBaseUri.ts       - CLI: set contract baseURI
    mintTokens.ts       - CLI: mint tokens
    syncDb.ts           - CLI: sync to database
    pipeline.ts         - CLI: full end-to-end pipeline
  index.ts              - Main CLI entry point
```

## Key Conventions
- All output files saved to `./output/` directory
- Pipeline state passed via JSON files in `./output/`
- baseURI must have trailing slash (enforced by contractService)
- Token IDs are SHA3-256 (keccak256) hashes of image filenames, stored as `bigint` / `DECIMAL(78,0)` in MySQL
- Each NFT item has two images (avatar + thumbnail) merged into one TB_NFTS row via `mergeRecords`
- TB_NFTS uses ENUM columns for `category` (snake_case: `body_acc`, `head_acc`, etc.) and `rarity` (`common`, `rare`, `epic`)
- Image files supported: .png, .jpg, .jpeg, .gif, .svg, .webp

## Environment Variables
See `.env.example` for all required variables.

## Related
- **Contract repo**: `openrun-contract` (Foundry, Solidity)
- **Contract**: OpenRun ERC-1155 on Status Network Sepolia
