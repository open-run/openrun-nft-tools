export interface NFTMetadata {
  name: string;
  description: string;
  image: string;
  external_url?: string;
  attributes?: { trait_type: string; value: string | number }[];
}

export type Category =
  | "body_acc"
  | "head_acc"
  | "ear_acc"
  | "top"
  | "shoes"
  | "face"
  | "skin"
  | "pants"
  | "hair";

export type Rarity = "common" | "rare" | "epic";

export interface NFTRecord {
  tokenId: bigint;
  name: string;
  description: string | null;
  category: Category;
  rarity: Rarity;
  thumbnailCid: string | null;
  avatarCid: string | null;
}

export interface GroupUploadItem {
  name: string;
  type: "file" | "folder";
  cid: string;
  ipfsUrl: string;
  fileId: string;
  children?: string[]; // image filenames inside folder-type items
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
  nameHash: string;     // SHA3-256 hex of "parentFolder/name" — used as file stem and token ID
  fileName: string;     // nameHash + ".json"
  filePath: string;     // absolute path to the generated JSON
  imageCID: string;     // raw CID string
  category: string;     // from GroupUploadResult.category
  parentFolder: string; // from GroupUploadResult.parentFolder
}
