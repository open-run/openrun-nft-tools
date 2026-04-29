# OpenRun NFT Tools

CLI toolset for mass-uploading images to Pinata IPFS, generating ERC-1155 metadata, minting NFTs on the OpenRun contract, and syncing NFT data to MySQL.

## Prerequisites

- Node.js (v18+)
- npm
- A [Pinata](https://pinata.cloud) account with JWT token
- Access to an OpenRun ERC-1155 contract (Status Network Sepolia)
- MySQL database (for `sync-db` step)

## Installation

```bash
npm install
cp .env.example .env
# Edit .env with your credentials
```

## Step-by-Step Workflow

Each command can be run individually, allowing you to verify results between steps. All intermediate files are saved to `./output/`.

### Step 1: Upload Images

```bash
npm run upload-images
```

- **Reads**: Image files from `IMAGES_DIR` (default `./images`)
- **Produces**: `./output/grouped-upload-results.json`
- **Verify**: Check your Pinata dashboard for uploaded files. Review the JSON output to confirm all images were uploaded with valid CIDs.

### Step 2: Generate Metadata

```bash
npm run generate-metadata
```

- **Reads**: `./output/grouped-upload-results.json`
- **Produces**: `./output/metadata/*.json` and `./output/metadata-results.json`
- **Verify**: Open the JSON files in `./output/metadata/` to confirm each token has correct `name`, `description`, and `image` URI pointing to the Pinata gateway.

### Step 3: Upload Metadata

```bash
npm run upload-metadata
```

- **Reads**: `./output/metadata/` folder
- **Produces**: `./output/metadata-cid.txt`
- **Verify**: Open `metadata-cid.txt` and check the CID on an IPFS gateway (e.g. `https://<your-gateway>.mypinata.cloud/ipfs/<CID>/`).

### Step 4: Set Base URI

```bash
npm run set-base-uri
```

- **Reads**: `./output/metadata-cid.txt`
- **Produces**: On-chain transaction setting `baseURI` on the contract
- **Verify**: Confirm the transaction on a block explorer (Status Network Sepolia). The base URI should be `ipfs://<CID>/` with a trailing slash.

### Step 5: Mint Tokens

```bash
npm run mint-tokens -- --to <wallet-address>
```

- **Reads**: `./output/metadata-results.json`, CLI flags (`--to`, optional `--amount`)
- **Produces**: On-chain mint transaction(s)
- **Note**: Token IDs are derived from SHA3-256 hashes of image filenames (not sequential integers)
- **Verify**: Check the recipient's token balance on the block explorer.

### Step 6: Sync to Database

```bash
npm run sync-db
```

- **Reads**: `./output/metadata-results.json`
- **Produces**: Records in the `tb_nfts` MySQL table (creates the table if it doesn't exist)
- **Note**: Merges avatar and thumbnail entries by name into a single row with both CIDs. Orphans (avatar-only or thumbnail-only) are allowed with nullable CID columns.
- **Verify**: Query the database to confirm records were inserted correctly.

## One-Shot Pipeline

To run all steps at once without manual verification between steps:

```bash
npm run pipeline -- --to <wallet-address> --dir ./images
```

## Environment Variables

See `.env.example` for all required variables:

| Variable | Description |
|----------|-------------|
| `PINATA_IMAGES_JWT` | Pinata API JWT token for the images account |
| `PINATA_IMAGES_GATEWAY` | Pinata gateway domain for the images account |
| `PINATA_METADATA_JWT` | Pinata API JWT token for the metadata account |
| `PINATA_METADATA_GATEWAY` | Pinata gateway domain for the metadata account |
| `RPC_URL` | Blockchain RPC endpoint |
| `PRIVATE_KEY` | Wallet private key for contract transactions |
| `CONTRACT_ADDRESS` | Deployed OpenRun contract address |
| `DB_HOST` | MySQL host |
| `DB_PORT` | MySQL port |
| `DB_USER` | MySQL user |
| `DB_PASSWORD` | MySQL password |
| `DB_NAME` | MySQL database name |
| `METADATA_BASE_NAME` | Default NFT name prefix |
| `METADATA_BASE_DESCRIPTION` | Default NFT description |
| `IMAGES_DIR` | Source images directory |

## Project Structure

```
src/
  config/index.ts       - Environment configuration
  types/index.ts        - TypeScript interfaces
  services/
    pinataService.ts    - Pinata IPFS upload (images + metadata folder)
    metadataService.ts  - ERC-1155 metadata JSON generation
    contractService.ts  - OpenRun contract interaction (ethers.js)
    dbService.ts        - MySQL tb_nfts CRUD operations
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

## Related

- **Contract repo**: `openrun-contract` (Foundry, Solidity)
- **Contract**: OpenRun ERC-1155 on Status Network Sepolia
