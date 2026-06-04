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

export type ImageRole = "thumbnail" | "avatar" | "avatar_back";

export interface NftRecord {
  name: string;
  category: Category;
  rarity: Rarity;
  thumbnailRef: string | null;
  avatarRef: string | null;
  avatar2Ref: string | null;
}

export interface NftTokenRecord {
  tokenId: bigint;
  imageRole: ImageRole;
}

export interface NftWithTokens {
  nft: NftRecord;
  tokens: NftTokenRecord[];
}

export interface GroupUploadItem {
  name: string; // file name (basename with extension)
  dir: string;  // directory path relative to the category ("" if at category root)
  ref: string;  // Swarm reference (bare hex)
  url: string;  // public gateway URL
}

export interface GroupUploadResult {
  groupName: string;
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
  imageRef: string;     // bare Swarm reference of the image
  category: string;     // from GroupUploadResult.category
  parentFolder: string; // from GroupUploadResult.parentFolder
}
