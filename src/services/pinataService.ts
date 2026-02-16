import { PinataSDK } from "pinata";
import fs from "fs";
import path from "path";
import { config } from "../config";
import { UploadResult } from "../types";

const pinata = new PinataSDK({
  pinataJwt: config.pinataJwt,
  pinataGateway: config.pinataGateway,
});

const IMAGE_EXTENSIONS = [".png", ".jpg", ".jpeg", ".gif", ".svg", ".webp"];

function isImageFile(fileName: string): boolean {
  return IMAGE_EXTENSIONS.includes(path.extname(fileName).toLowerCase());
}

export async function uploadImages(
  imagesDir: string
): Promise<UploadResult[]> {
  const absDir = path.resolve(imagesDir);
  const files = fs.readdirSync(absDir).filter(isImageFile).sort();

  if (files.length === 0) {
    throw new Error(`No image files found in ${absDir}`);
  }

  console.log(`Found ${files.length} images to upload...`);
  const results: UploadResult[] = [];

  for (const fileName of files) {
    const filePath = path.join(absDir, fileName);
    const fileBuffer = fs.readFileSync(filePath);
    const file = new File([fileBuffer], fileName, {
      type: `image/${path.extname(fileName).slice(1)}`,
    });

    console.log(`  Uploading ${fileName}...`);
    const upload = await pinata.upload.file(file);
    const cid = upload.cid;
    const ipfsUrl = `ipfs://${cid}`;

    results.push({ fileName, cid, ipfsUrl });
    console.log(`  Done: ${fileName} -> ${cid}`);
  }

  return results;
}

/**
 * Upload a folder of metadata JSON files to Pinata using the v1 pinning API.
 * The SDK doesn't have a folder upload method, so we use the REST API directly.
 * This creates a single IPFS directory CID containing all the JSON files,
 * which is required for the baseURI + tokenId.json pattern.
 */
export async function uploadMetadataFolder(
  metadataDir: string
): Promise<string> {
  const absDir = path.resolve(metadataDir);
  const files = fs
    .readdirSync(absDir)
    .filter((f) => f.endsWith(".json"))
    .sort();

  if (files.length === 0) {
    throw new Error(`No JSON files found in ${absDir}`);
  }

  console.log(`Uploading ${files.length} metadata files as folder...`);

  // Use Pinata v1 REST API for folder upload (pinFileToIPFS with directory)
  const formData = new FormData();

  for (const fileName of files) {
    const filePath = path.join(absDir, fileName);
    const fileBuffer = fs.readFileSync(filePath);
    const blob = new Blob([fileBuffer], { type: "application/json" });
    // The path format "metadata/{fileName}" creates a folder structure on IPFS
    formData.append("file", blob, `metadata/${fileName}`);
  }

  const metadata = JSON.stringify({ name: "openrun-metadata" });
  formData.append("pinataMetadata", metadata);

  const options = JSON.stringify({ wrapWithDirectory: true });
  formData.append("pinataOptions", options);

  const response = await fetch(
    "https://api.pinata.cloud/pinning/pinFileToIPFS",
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${config.pinataJwt}`,
      },
      body: formData,
    }
  );

  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(`Pinata folder upload failed: ${response.status} ${errorText}`);
  }

  const result = (await response.json()) as { IpfsHash: string };
  // The folder CID wraps the "metadata" subdirectory, so the full path is:
  // ipfs://{folderCID}/metadata/{tokenId}.json
  const folderCID = `${result.IpfsHash}/metadata`;

  console.log(`Done: Metadata folder uploaded -> ${folderCID}`);
  return folderCID;
}
