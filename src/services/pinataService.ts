import { PinataSDK } from "pinata";
import fs from "fs";
import path from "path";
import { config } from "../config";
import {
  UploadResult,
  GroupUploadItem,
  GroupUploadResult,
  GroupedUploadResults,
} from "../types";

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

/**
 * Upload a subfolder of image files to Pinata as a single IPFS directory object.
 * Uses the v1 REST API with wrapWithDirectory, similar to uploadMetadataFolder.
 */
async function uploadFolderToIPFS(
  folderPath: string,
  folderName: string
): Promise<string> {
  const files = fs.readdirSync(folderPath).filter(isImageFile).sort();

  if (files.length === 0) {
    throw new Error(`No image files found in folder ${folderPath}`);
  }

  const formData = new FormData();

  for (const fileName of files) {
    const filePath = path.join(folderPath, fileName);
    const fileBuffer = fs.readFileSync(filePath);
    const ext = path.extname(fileName).slice(1);
    const blob = new Blob([fileBuffer], { type: `image/${ext}` });
    formData.append("file", blob, `${folderName}/${fileName}`);
  }

  const metadata = JSON.stringify({ name: folderName });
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
    throw new Error(
      `Pinata folder upload failed: ${response.status} ${errorText}`
    );
  }

  const result = (await response.json()) as { IpfsHash: string };
  return `${result.IpfsHash}/${folderName}`;
}

/**
 * Look up the Pinata internal file ID for a given CID.
 * The groups.addFiles API requires file IDs, not CIDs.
 */
async function lookupFileId(cid: string): Promise<string> {
  // The CID might be "hash/folderName" — use the root hash for lookup
  const rootCid = cid.includes("/") ? cid.split("/")[0] : cid;
  const result = await pinata.files.list().cid(rootCid);
  const files = result.files;
  if (!files || files.length === 0) {
    throw new Error(`Could not find Pinata file ID for CID: ${rootCid}`);
  }
  return files[0].id;
}

/**
 * Upload images from a hierarchical directory structure to Pinata,
 * organized into groups by parent/category.
 *
 * Directory structure:
 *   imagesDir/
 *     avatar/          (parent folder)
 *       bodyAcc/       (category - flat: contains image files)
 *       face/          (category - nested: contains sub-subfolders)
 *         face1/
 *         face2/
 *     thumbnail/       (parent folder)
 *       ...
 *
 * Each category becomes a Pinata group named "parent_category".
 * Flat categories: each image uploaded individually.
 * Nested categories: each sub-subfolder uploaded as a single IPFS directory.
 */
export async function uploadImagesGrouped(
  imagesDir: string
): Promise<GroupedUploadResults> {
  const absDir = path.resolve(imagesDir);
  const groups: GroupUploadResult[] = [];
  let totalItems = 0;

  // Read parent folders
  const parentFolders = fs
    .readdirSync(absDir)
    .filter((f) => fs.statSync(path.join(absDir, f)).isDirectory())
    .sort();

  if (parentFolders.length === 0) {
    throw new Error(`No parent folders found in ${absDir}`);
  }

  console.log(
    `Found ${parentFolders.length} parent folder(s): ${parentFolders.join(", ")}\n`
  );

  for (const parent of parentFolders) {
    const parentPath = path.join(absDir, parent);
    const categories = fs
      .readdirSync(parentPath)
      .filter((f) => fs.statSync(path.join(parentPath, f)).isDirectory())
      .sort();

    for (const category of categories) {
      const categoryPath = path.join(parentPath, category);
      const groupName = `${parent}_${category}`;
      const entries = fs.readdirSync(categoryPath);

      // Classify entries
      const imageFiles = entries.filter((e) => isImageFile(e)).sort();
      const subDirs = entries
        .filter((e) =>
          fs.statSync(path.join(categoryPath, e)).isDirectory()
        )
        .sort();

      if (imageFiles.length === 0 && subDirs.length === 0) {
        console.warn(`  [SKIP] ${groupName}: empty category`);
        continue;
      }

      // Create Pinata group
      console.log(`Creating group: ${groupName}`);
      const group = await pinata.groups.create({ name: groupName });
      const groupId = group.id;
      const items: GroupUploadItem[] = [];

      // Upload flat image files
      for (const fileName of imageFiles) {
        const filePath = path.join(categoryPath, fileName);
        const fileBuffer = fs.readFileSync(filePath);
        const file = new File([fileBuffer], fileName, {
          type: `image/${path.extname(fileName).slice(1)}`,
        });

        console.log(`  Uploading file: ${fileName}`);
        const upload = await pinata.upload.file(file).group(groupId);

        items.push({
          name: fileName,
          type: "file",
          cid: upload.cid,
          ipfsUrl: `ipfs://${upload.cid}`,
          fileId: upload.id,
        });
      }

      // Upload nested sub-subfolders as directory objects
      for (const subDir of subDirs) {
        const subDirPath = path.join(categoryPath, subDir);

        console.log(`  Uploading folder: ${subDir}/`);
        const folderCid = await uploadFolderToIPFS(subDirPath, subDir);
        const fileId = await lookupFileId(folderCid);

        // Add to group
        await pinata.groups.addFiles({ groupId, files: [fileId] });

        items.push({
          name: subDir,
          type: "folder",
          cid: folderCid,
          ipfsUrl: `ipfs://${folderCid}`,
          fileId,
        });
      }

      totalItems += items.length;
      groups.push({
        groupName,
        groupId,
        parentFolder: parent,
        category,
        items,
      });

      console.log(
        `  Done: ${groupName} (${items.length} item(s))\n`
      );
    }
  }

  return {
    groups,
    totalItems,
    totalGroups: groups.length,
  };
}
