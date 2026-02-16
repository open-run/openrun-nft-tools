export interface NFTMetadata {
  name: string;
  description: string;
  image: string;
  external_url?: string;
  attributes?: { trait_type: string; value: string | number }[];
}

export interface NFTRecord {
  id?: number;
  tokenId: number;
  name: string;
  description: string;
  imageCID: string;
  metadataCID: string;
  contractAddress: string;
  txHash?: string;
  mintedTo?: string;
  createdAt?: Date;
}

export interface UploadResult {
  fileName: string;
  cid: string;
  ipfsUrl: string;
}

export interface MetadataGenerationResult {
  tokenId: number;
  filePath: string;
  fileName: string;
  imageCID: string;
}

export interface PipelineResult {
  uploadedImages: UploadResult[];
  metadataCID: string;
  baseURI: string;
  mintTxHash?: string;
  dbRecords: number;
}
