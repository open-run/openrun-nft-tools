import { Bee } from "@ethersphere/bee-js";
import fs from "fs";
import path from "path";
import { config } from "../config";
import { swarmBzzUrl } from "../utils/swarmUrl";
import {
  GroupUploadItem,
  GroupUploadResult,
  GroupedUploadResults,
} from "../types";

const bee = new Bee(config.swarmBeeApiUrl);
const BATCH = config.swarmStampBatchId;

// deferred:false — push to the network before returning, so references are
// immediately retrievable via the gateway used for baseURI.
// pin:true — protect the chunks from local garbage collection, so the node
// backing the public gateway always retains what it serves.
const UPLOAD_OPTS = { deferred: false, pin: true } as const;

const IMAGE_EXTENSIONS = [".png", ".jpg", ".jpeg", ".gif", ".svg", ".webp"];

function isImageFile(fileName: string): boolean {
  return IMAGE_EXTENSIONS.includes(path.extname(fileName).toLowerCase());
}

const MIME_TYPES: Record<string, string> = {
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".gif": "image/gif",
  ".svg": "image/svg+xml",
  ".webp": "image/webp",
};

function contentTypeFor(fileName: string): string {
  return MIME_TYPES[path.extname(fileName).toLowerCase()] ?? "application/octet-stream";
}

/** Extract a plain hex reference string, tolerant of bee-js version differences. */
function toHex(ref: unknown): string {
  if (typeof ref === "string") return ref;
  return (ref as { toHex(): string }).toHex();
}

/**
 * Upload a folder of metadata JSON files to Swarm as a single collection.
 * Returns the bare manifest reference, which becomes the contract baseURI as
 * `${gateway}/bzz/<ref>/` (the contract appends `<tokenId>.json`).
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

  console.log(`Uploading ${fileNames.length} metadata files as collection...`);

  const files = fileNames.map((fileName) => {
    const fileBuffer = fs.readFileSync(path.join(absDir, fileName));
    return new File([fileBuffer], fileName, { type: "application/json" });
  });

  const result = await bee.uploadFiles(BATCH, files, UPLOAD_OPTS);
  const reference = toHex(result.reference);

  console.log(`Done: Metadata folder uploaded -> ${reference}`);
  return reference;
}

/** Recursively collect image file paths under a directory (flattened). */
function collectImageFiles(dir: string): string[] {
  const files: string[] = [];
  for (const entry of fs.readdirSync(dir).sort()) {
    const entryPath = path.join(dir, entry);
    if (fs.statSync(entryPath).isDirectory()) {
      files.push(...collectImageFiles(entryPath));
    } else if (isImageFile(entry)) {
      files.push(entryPath);
    }
  }
  return files;
}

/**
 * Fail fast if two files within the same parent folder share a basename
 * (sans extension). NFT names and token IDs derive from basenames
 * (`keccak256("<parentFolder>/<name>")`), so a duplicate would silently
 * overwrite the other item's metadata. Basenames are NFC-normalized because
 * macOS stores filenames in NFD.
 */
function assertNoDuplicateNames(
  parent: string,
  filesByCategory: Map<string, string[]>
): void {
  const seen = new Map<string, string>();
  const collisions: string[] = [];

  for (const files of filesByCategory.values()) {
    for (const filePath of files) {
      const base = path
        .basename(filePath, path.extname(filePath))
        .normalize("NFC");
      const existing = seen.get(base);
      if (existing) {
        collisions.push(`  "${base}": ${existing} <-> ${filePath}`);
      } else {
        seen.set(base, filePath);
      }
    }
  }

  if (collisions.length > 0) {
    throw new Error(
      `Duplicate image names in "${parent}/" (names map to token IDs, so they must be unique per parent folder):\n` +
        collisions.join("\n")
    );
  }
}

/**
 * Upload images from a hierarchical directory structure to Swarm, organized
 * into groups by parent/category (mirroring the source layout).
 *
 * Directory structure:
 *   imagesDir/
 *     avatar/          (parent folder)
 *       bodyAcc/       (category)
 *       top/           (category — may contain nested subfolders)
 *         top1/
 *         top2/
 *     thumbnail/       (parent folder)
 *       ...
 *
 * Every image file — including files inside nested subfolders, which are
 * flattened — is uploaded individually and gets its own permanent
 * content-addressed reference. Re-uploading identical content is free
 * (chunks dedupe), and uploads are pinned on the node.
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

    // Pre-scan the whole parent tree and fail before any upload happens
    const filesByCategory = new Map<string, string[]>();
    for (const category of categories) {
      filesByCategory.set(
        category,
        collectImageFiles(path.join(parentPath, category))
      );
    }
    assertNoDuplicateNames(parent, filesByCategory);

    for (const category of categories) {
      const categoryPath = path.join(parentPath, category);
      const groupName = `${parent}_${category}`;
      const imageFiles = filesByCategory.get(category)!;

      if (imageFiles.length === 0) {
        console.warn(`  [SKIP] ${groupName}: empty category`);
        continue;
      }

      console.log(`Uploading group: ${groupName}`);
      const items: GroupUploadItem[] = [];

      for (const filePath of imageFiles) {
        const fileName = path.basename(filePath);
        const dir = path.relative(categoryPath, path.dirname(filePath));
        const fileBuffer = fs.readFileSync(filePath);

        console.log(`  Uploading file: ${dir ? `${dir}/` : ""}${fileName}`);
        const result = await bee.uploadFile(BATCH, fileBuffer, fileName, {
          contentType: contentTypeFor(fileName),
          ...UPLOAD_OPTS,
        });
        const reference = toHex(result.reference);

        items.push({
          name: fileName,
          dir,
          ref: reference,
          url: swarmBzzUrl(reference),
        });
      }

      totalItems += items.length;
      groups.push({
        groupName,
        parentFolder: parent,
        category,
        items,
      });

      console.log(`  Done: ${groupName} (${items.length} item(s))\n`);
    }
  }

  return {
    groups,
    totalItems,
    totalGroups: groups.length,
  };
}
