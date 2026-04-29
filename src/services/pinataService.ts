import { PinataSDK } from "pinata";
import fs from "fs";
import path from "path";
import { config } from "../config";
import {
  GroupUploadItem,
  GroupUploadResult,
  GroupedUploadResults,
} from "../types";

const pinataImages = new PinataSDK({
  pinataJwt: config.pinataImagesJwt,
  pinataGateway: config.pinataImagesGateway,
});

const pinataMetadata = new PinataSDK({
  pinataJwt: config.pinataMetadataJwt,
  pinataGateway: config.pinataMetadataGateway,
});

const IMAGE_EXTENSIONS = [".png", ".jpg", ".jpeg", ".gif", ".svg", ".webp"];

function isImageFile(fileName: string): boolean {
  return IMAGE_EXTENSIONS.includes(path.extname(fileName).toLowerCase());
}

/**
 * Upload a folder of metadata JSON files to Pinata as a public IPFS directory.
 * Uses SDK v2 fileArray to create a single IPFS directory CID containing all
 * the JSON files, which is required for the baseURI + tokenId.json pattern.
 */
export async function uploadMetadataFolder(
  metadataDir: string
): Promise<string> {
  const absDir = path.resolve(metadataDir);
  const fileNames = fs
    .readdirSync(absDir)
    .filter((f) => f.endsWith(".json"))
    .sort();

  if (fileNames.length === 0) {
    throw new Error(`No JSON files found in ${absDir}`);
  }

  console.log(`Uploading ${fileNames.length} metadata files as folder...`);

  const files = fileNames.map((fileName) => {
    const fileBuffer = fs.readFileSync(path.join(absDir, fileName));
    return new File([fileBuffer], fileName, { type: "application/json" });
  });

  const upload = await pinataMetadata.upload.public
    .fileArray(files)
    .name("openrun-metadata");

  console.log(`Done: Metadata folder uploaded -> ${upload.cid}`);
  return upload.cid;
}

/**
 * Upload images from a hierarchical directory structure to Pinata (public IPFS),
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

      // Find or create public Pinata group (avoid duplicates)
      console.log(`Creating group: ${groupName}`);
      const existingGroups = await pinataImages.groups.public.list().name(groupName);
      const existing = existingGroups.groups.find((g) => g.name === groupName);
      const group = existing
        ? existing
        : await pinataImages.groups.public.create({ name: groupName });
      const groupId = group.id;
      const items: GroupUploadItem[] = [];

      // Fetch existing files in this group to skip duplicates
      const existingFiles = existing
        ? (await pinataImages.files.public.list().group(groupId)).files
        : [];
      const existingNames = new Set(existingFiles.map((f) => f.name));

      // Upload flat image files (public IPFS)
      for (const fileName of imageFiles) {
        if (existingNames.has(fileName)) {
          console.log(`  [SKIP] ${fileName}: already uploaded`);
          const ef = existingFiles.find((f) => f.name === fileName)!;
          items.push({
            name: fileName,
            type: "file",
            cid: ef.cid,
            ipfsUrl: `ipfs://${ef.cid}`,
            fileId: ef.id,
          });
          continue;
        }

        const filePath = path.join(categoryPath, fileName);
        const fileBuffer = fs.readFileSync(filePath);
        const file = new File([fileBuffer], fileName, {
          type: `image/${path.extname(fileName).slice(1)}`,
        });

        console.log(`  Uploading file: ${fileName}`);
        const upload = await pinataImages.upload.public
          .file(file)
          .group(groupId);

        items.push({
          name: fileName,
          type: "file",
          cid: upload.cid,
          ipfsUrl: `ipfs://${upload.cid}`,
          fileId: upload.id,
        });
      }

      // Upload nested sub-subfolders as IPFS directory objects
      for (const subDir of subDirs) {
        const subDirPath = path.join(categoryPath, subDir);
        const subFiles = fs.readdirSync(subDirPath).filter(isImageFile).sort();

        if (existingNames.has(subDir)) {
          console.log(`  [SKIP] ${subDir}/: already uploaded`);
          const ef = existingFiles.find((f) => f.name === subDir)!;
          items.push({
            name: subDir,
            type: "folder",
            cid: ef.cid,
            ipfsUrl: `ipfs://${ef.cid}`,
            fileId: ef.id,
            children: subFiles,
          });
          continue;
        }

        if (subFiles.length === 0) {
          console.warn(`  [SKIP] ${subDir}/: no image files`);
          continue;
        }

        const fileArray = subFiles.map((fileName) => {
          const fileBuffer = fs.readFileSync(path.join(subDirPath, fileName));
          return new File([fileBuffer], fileName, {
            type: `image/${path.extname(fileName).slice(1)}`,
          });
        });

        console.log(`  Uploading folder: ${subDir}/`);
        const upload = await pinataImages.upload.public
          .fileArray(fileArray)
          .group(groupId)
          .name(subDir);

        items.push({
          name: subDir,
          type: "folder",
          cid: upload.cid,
          ipfsUrl: `ipfs://${upload.cid}`,
          fileId: upload.id,
          children: subFiles,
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
