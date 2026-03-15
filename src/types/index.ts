export interface NFTMetadata {
  name: string;
  description: string;
  image: string;
  external_url?: string;
  attributes?: { trait_type: string; value: string | number }[];
}

export interface NFTRecord {
  id?: number;
  tokenId: bigint;
  name: string;
  description: string;
  imageCID: string;
  metadataCID: string;
  contractAddress: string;
  txHash?: string;
  mintedTo?: string;
  createdAt?: Date;
}

export interface GroupUploadItem {
  name: string;
  type: "file" | "folder";
  cid: string;
  ipfsUrl: string;
  fileId: string;
}

export interface GroupUploadResult {
  groupName: string;
  groupId: string;
  parentFolder: string;
  category: string;
  items: GroupUploadItem[];
}

export interface GroupedUploadResults {
  groups: GroupUploadResult[];
  totalItems: number;
  totalGroups: number;
}

export interface GroupMetadataResult {
  name: string;         // item name without extension (e.g., "shoes1")
  nameHash: string;     // SHA3-256 hex of name — used as file stem and future token ID
  fileName: string;     // nameHash + ".json"
  filePath: string;     // absolute path to the generated JSON
  imageCID: string;     // raw CID string
  category: string;     // from GroupUploadResult.category
  parentFolder: string; // from GroupUploadResult.parentFolder
}
