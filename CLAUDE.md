# OpenRun NFT Tools

## Project Overview
CLI toolset for mass-uploading images to Swarm (decentralized storage), generating ERC-1155 metadata, minting NFTs on the OpenRun contract, and syncing NFT data to MySQL.

## Tech Stack
- **Language**: TypeScript (Node.js)
- **Swarm**: `@ethersphere/bee-js` v12 against a Bee node; individual file + collection uploads stamped with a postage batch
- **Blockchain**: ethers.js v6 for OpenRun ERC-1155 contract interaction
- **Database**: mysql2/promise for MySQL (tb_nfts table)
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
npm run upload-images        # Upload images from IMAGES_DIR to Swarm
npm run generate-metadata    # Generate ERC-1155 metadata JSONs
npm run upload-metadata      # Upload metadata folder to Swarm
npm run set-base-uri         # Set baseURI on the OpenRun contract
npm run mint-tokens          # Mint tokens on the OpenRun contract
npm run sync-db              # Sync NFT records to tb_nfts MySQL table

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
    swarmService.ts     - Swarm upload via bee-js (images + metadata collection)
    metadataService.ts  - ERC-1155 metadata JSON generation
    contractService.ts  - OpenRun contract interaction (ethers.js)
    dbService.ts        - MySQL tb_nfts CRUD operations
  utils/
    mergeRecords.ts     - Merge avatar/thumbnail metadata into NFTRecords
    swarmUrl.ts         - Build gateway URLs (bzz) for image refs and baseURI
  commands/
    uploadImages.ts     - CLI: upload images
    generateMetadata.ts - CLI: generate + upload metadata
    uploadMetadata.ts   - CLI: upload metadata folder to Swarm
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
- Each NFT item has two images (avatar + thumbnail) merged into one tb_nfts row via `mergeRecords`
- tb_nfts uses ENUM columns for `category` (snake_case: `body_acc`, `head_acc`, etc.) and `rarity` (`common`, `rare`, `epic`)
- Image files supported: .png, .jpg, .jpeg, .gif, .svg, .webp
- Every image is uploaded **individually** (nested category subfolders are flattened) and gets its own permanent Swarm reference; uploads are pinned on the node (`pin: true`) and pushed synchronously (`deferred: false`)
- Image basenames must be **unique per parent folder** (they map to token IDs via `keccak256("<parent>/<name>")`); `uploadImagesGrouped` fail-fast throws on NFC-normalized duplicates
- Bare Swarm references are stored in the tb_nfts `thumbnail_ref` / `avatar_ref` / `avatar2_ref` columns; public URLs are built as `${SWARM_GATEWAY_URL}/bzz/<ref>` via `utils/swarmUrl.ts`. The contract baseURI and each metadata `image` use that gateway form
- The collection grows over time: per-image refs never change; each drop regenerates the full metadata folder, uploads it (new ref in `output/metadata-ref.txt`), and re-points the contract baseURI
- `rarity.json` may key either a file's basename or its category subfolder name (file key wins)
- Uploads require a usable postage stamp batch (`SWARM_STAMP_BATCH_ID`) on the Bee node; identical chunks are content-addressed so re-uploads are free

## Environment Variables
See `.env.example` for all required variables.

## Related
- **Contract repo**: `openrun-contract` (Foundry, Solidity)
- **Contract**: OpenRun ERC-1155 on Base Sepolia
