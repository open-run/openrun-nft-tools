import { ethers } from "ethers";
import { config } from "../config";

const OPENRUN_ABI = [
  "function setBaseURI(string memory newBaseURI) external",
  "function mintToken(address to, uint256 tokenId, uint256 amount) external",
  "function mintBatchTokens(address to, uint256[] memory tokenIds, uint256[] memory amounts) external",
  "function uri(uint256 tokenId) public view returns (string memory)",
];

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
): Promise<string> {
  console.log(`Minting token ${tokenId} (amount: ${amount}) to ${to}...`);

  const contract = getContract();
  const tx = await contract.mintToken(to, tokenId, amount);
  await tx.wait();

  console.log(`✓ Minted token ${tokenId}. TX: ${tx.hash}`);
  return tx.hash;
}

export async function mintBatchTokens(
  to: string,
  tokenIds: bigint[],
  amounts: number[]
): Promise<string> {
  console.log(
    `Batch minting ${tokenIds.length} tokens to ${to}...`
  );

  const contract = getContract();
  const tx = await contract.mintBatchTokens(to, tokenIds, amounts);
  await tx.wait();

  console.log(`✓ Batch minted ${tokenIds.length} tokens. TX: ${tx.hash}`);
  return tx.hash;
}

export async function getTokenURI(tokenId: bigint): Promise<string> {
  const contract = getContract();
  return await contract.uri(tokenId);
}
