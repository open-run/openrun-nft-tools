import { ethers } from "ethers";
import { config } from "../config";

const OPENRUN_ABI = [
  "function setBaseURI(string memory newBaseURI) external",
  "function mintToken(address to, uint256 tokenId, uint256 amount) external",
  "function mintBatchTokens(address to, uint256[] memory tokenIds, uint256[] memory amounts) external",
  "function uri(uint256 tokenId) public view returns (string memory)",
];

const ERC1155_TRANSFER_IFACE = ethers.Interface.from([
  "event TransferSingle(address indexed operator, address indexed from, address indexed to, uint256 id, uint256 value)",
  "event TransferBatch(address indexed operator, address indexed from, address indexed to, uint256[] ids, uint256[] values)",
]);

export type MintTransactionResult = {
  txHash: string;
  tokenIds: bigint[];
};

function parseMintedTokenIdsFromReceipt(
  receipt: ethers.TransactionReceipt,
  contractAddress: string
): bigint[] {
  const target = contractAddress.toLowerCase();
  const ids: bigint[] = [];
  for (const log of receipt.logs) {
    if (log.address.toLowerCase() !== target) continue;
    try {
      const parsed = ERC1155_TRANSFER_IFACE.parseLog({
        topics: log.topics as string[],
        data: log.data,
      });
      if (!parsed) continue;
      if (parsed.name === "TransferSingle") {
        ids.push(parsed.args.id as bigint);
      } else if (parsed.name === "TransferBatch") {
        ids.push(...(parsed.args.ids as bigint[]));
      }
    } catch {
      continue;
    }
  }
  return ids;
}

function getContract(): ethers.Contract {
  const provider = new ethers.JsonRpcProvider(config.rpcUrl);
  const wallet = new ethers.Wallet(config.privateKey, provider);
  return new ethers.Contract(config.contractAddress, OPENRUN_ABI, wallet);
}

export async function setBaseURI(baseURI: string): Promise<string> {
  // Ensure trailing slash for correct URI concatenation
  const uri = baseURI.endsWith("/") ? baseURI : baseURI + "/";
  console.log(`Setting baseURI to: ${uri}`);

  const contract = getContract();
  const tx = await contract.setBaseURI(uri);
  await tx.wait();

  console.log(`✓ baseURI set. TX: ${tx.hash}`);
  return tx.hash;
}

export async function mintToken(
  to: string,
  tokenId: bigint,
  amount: number
): Promise<MintTransactionResult> {
  console.log(`Minting token ${tokenId} (amount: ${amount}) to ${to}...`);

  const contract = getContract();
  const tx = await contract.mintToken(to, tokenId, amount);
  const receipt = await tx.wait();
  if (!receipt) {
    throw new Error("Mint transaction receipt unavailable");
  }

  let tokenIds = parseMintedTokenIdsFromReceipt(receipt, config.contractAddress);
  if (tokenIds.length === 0) {
    console.warn(
      "No ERC-1155 transfer events in receipt; using requested token id."
    );
    tokenIds = [tokenId];
  }

  console.log(`✓ Minted token ${tokenId}. TX: ${tx.hash}`);
  return { txHash: tx.hash, tokenIds };
}

export async function mintBatchTokens(
  to: string,
  tokenIds: bigint[],
  amounts: number[]
): Promise<MintTransactionResult> {
  console.log(
    `Batch minting ${tokenIds.length} tokens to ${to}...`
  );

  const contract = getContract();
  const tx = await contract.mintBatchTokens(to, tokenIds, amounts);
  const receipt = await tx.wait();
  if (!receipt) {
    throw new Error("Mint batch transaction receipt unavailable");
  }

  const mintedIds = parseMintedTokenIdsFromReceipt(
    receipt,
    config.contractAddress
  );
  if (mintedIds.length === 0) {
    throw new Error(
      "Mint batch receipt contained no TransferSingle/TransferBatch events from the NFT contract."
    );
  }
  if (mintedIds.length !== tokenIds.length) {
    console.warn(
      `Receipt listed ${mintedIds.length} token id(s); calldata had ${tokenIds.length}. Using ids from logs.`
    );
  }

  console.log(`✓ Batch minted ${mintedIds.length} tokens. TX: ${tx.hash}`);
  return { txHash: tx.hash, tokenIds: mintedIds };
}

export async function getTokenURI(tokenId: bigint): Promise<string> {
  const contract = getContract();
  return await contract.uri(tokenId);
}
