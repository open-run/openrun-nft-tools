import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import fs from "fs";
import path from "path";
import os from "os";
import { keccak256, toUtf8Bytes } from "ethers";
import type { GroupedUploadResults } from "../types";
import { generateMetadataFromGrouped } from "./metadataService";

describe("metadataService", () => {
  let tmpDir: string;

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "meta-svc-test-"));
    vi.spyOn(console, "log").mockImplementation(() => {});
  });

  afterEach(() => {
    fs.rmSync(tmpDir, { recursive: true, force: true });
    vi.restoreAllMocks();
  });

  it("should use keccak256 for nameHash (matching Web3j sha3)", () => {
    const input: GroupedUploadResults = {
      groups: [
        {
          groupName: "avatar_bodyAcc",
          groupId: "g1",
          parentFolder: "avatar",
          category: "bodyAcc",
          items: [
            { name: "shoes1.png", type: "file", cid: "QmShoes1", ipfsUrl: "ipfs://QmShoes1", fileId: "f1" },
          ],
        },
      ],
      totalItems: 1,
      totalGroups: 1,
    };

    const results = generateMetadataFromGrouped(input, tmpDir);

    const expectedHash = BigInt(keccak256(toUtf8Bytes("avatar/shoes1"))).toString();
    expect(results[0].nameHash).toBe(expectedHash);
    expect(results[0].fileName).toBe(`${expectedHash}.json`);
  });

  it("should generate one metadata per flat file item", () => {
    const input: GroupedUploadResults = {
      groups: [
        {
          groupName: "avatar_bodyAcc",
          groupId: "g1",
          parentFolder: "avatar",
          category: "bodyAcc",
          items: [
            { name: "flag.png", type: "file", cid: "QmFlag", ipfsUrl: "ipfs://QmFlag", fileId: "f1" },
            { name: "shield.png", type: "file", cid: "QmShield", ipfsUrl: "ipfs://QmShield", fileId: "f2" },
          ],
        },
      ],
      totalItems: 2,
      totalGroups: 1,
    };

    const results = generateMetadataFromGrouped(input, tmpDir);

    expect(results).toHaveLength(2);
    expect(results[0].name).toBe("flag");
    expect(results[0].imageCID).toBe("QmFlag");
    expect(results[1].name).toBe("shield");
    expect(results[1].imageCID).toBe("QmShield");

    // Check written JSON
    const json = JSON.parse(fs.readFileSync(results[0].filePath, "utf-8"));
    expect(json.image).toBe("ipfs://QmFlag");
    expect(json.attributes).toContainEqual({
      trait_type: "image_type",
      value: "avatar",
    });
    expect(json.attributes).toContainEqual({
      trait_type: "rarity",
      value: "common",
    });
  });

  it("should expand folder items into per-child-image metadata", () => {
    const input: GroupedUploadResults = {
      groups: [
        {
          groupName: "avatar_face",
          groupId: "g1",
          parentFolder: "avatar",
          category: "face",
          items: [
            {
              name: "face1",
              type: "folder",
              cid: "QmFace1Dir",
              ipfsUrl: "ipfs://QmFace1Dir",
              fileId: "d1",
              children: ["eyes.png", "mouth.png"],
            },
          ],
        },
      ],
      totalItems: 1,
      totalGroups: 1,
    };

    const results = generateMetadataFromGrouped(input, tmpDir);

    expect(results).toHaveLength(2);

    // First child: eyes
    expect(results[0].name).toBe("eyes");
    expect(results[0].imageCID).toBe("QmFace1Dir/eyes.png");
    const eyesJson = JSON.parse(fs.readFileSync(results[0].filePath, "utf-8"));
    expect(eyesJson.image).toBe("ipfs://QmFace1Dir/eyes.png");
    expect(eyesJson.name).toBe("eyes");
    expect(eyesJson.attributes).toContainEqual({
      trait_type: "image_type",
      value: "avatar",
    });
    expect(eyesJson.attributes).toContainEqual({
      trait_type: "rarity",
      value: "common",
    });

    // Second child: mouth
    expect(results[1].name).toBe("mouth");
    expect(results[1].imageCID).toBe("QmFace1Dir/mouth.png");
  });

  it("should handle mixed flat files and folder items", () => {
    const input: GroupedUploadResults = {
      groups: [
        {
          groupName: "avatar_mixed",
          groupId: "g1",
          parentFolder: "avatar",
          category: "mixed",
          items: [
            { name: "logo.png", type: "file", cid: "QmLogo", ipfsUrl: "ipfs://QmLogo", fileId: "f1" },
            {
              name: "variant1",
              type: "folder",
              cid: "QmVar1Dir",
              ipfsUrl: "ipfs://QmVar1Dir",
              fileId: "d1",
              children: ["alt.png"],
            },
          ],
        },
      ],
      totalItems: 2,
      totalGroups: 1,
    };

    const results = generateMetadataFromGrouped(input, tmpDir);

    expect(results).toHaveLength(2);
    expect(results[0].name).toBe("logo");
    expect(results[0].imageCID).toBe("QmLogo");
    expect(results[1].name).toBe("alt");
    expect(results[1].imageCID).toBe("QmVar1Dir/alt.png");
  });

  it("should skip folder items without children and no imagesDir", () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const input: GroupedUploadResults = {
      groups: [
        {
          groupName: "avatar_face",
          groupId: "g1",
          parentFolder: "avatar",
          category: "face",
          items: [
            { name: "face1", type: "folder", cid: "QmFace1", ipfsUrl: "ipfs://QmFace1", fileId: "d1" },
          ],
        },
      ],
      totalItems: 1,
      totalGroups: 1,
    };

    const results = generateMetadataFromGrouped(input, tmpDir);

    expect(results).toHaveLength(0);
  });

  it("should resolve children from filesystem when not in JSON", () => {
    // Create fake images dir: imagesDir/avatar/face/face1/eyes.png
    const imagesDir = path.join(tmpDir, "images");
    const folderPath = path.join(imagesDir, "avatar", "face", "face1");
    fs.mkdirSync(folderPath, { recursive: true });
    fs.writeFileSync(path.join(folderPath, "eyes.png"), "fake");
    fs.writeFileSync(path.join(folderPath, "mouth.png"), "fake");

    const outputDir = path.join(tmpDir, "output");
    const input: GroupedUploadResults = {
      groups: [
        {
          groupName: "avatar_face",
          groupId: "g1",
          parentFolder: "avatar",
          category: "face",
          items: [
            { name: "face1", type: "folder", cid: "QmFace1Dir", ipfsUrl: "ipfs://QmFace1Dir", fileId: "d1" },
          ],
        },
      ],
      totalItems: 1,
      totalGroups: 1,
    };

    const results = generateMetadataFromGrouped(input, outputDir, imagesDir);

    expect(results).toHaveLength(2);
    expect(results[0].name).toBe("eyes");
    expect(results[0].imageCID).toBe("QmFace1Dir/eyes.png");
    expect(results[1].name).toBe("mouth");
    expect(results[1].imageCID).toBe("QmFace1Dir/mouth.png");
  });

  it("should set correct category and parentFolder from group", () => {
    const input: GroupedUploadResults = {
      groups: [
        {
          groupName: "thumbnail_shoes",
          groupId: "g1",
          parentFolder: "thumbnail",
          category: "shoes",
          items: [
            { name: "boot.png", type: "file", cid: "QmBoot", ipfsUrl: "ipfs://QmBoot", fileId: "f1" },
          ],
        },
      ],
      totalItems: 1,
      totalGroups: 1,
    };

    const results = generateMetadataFromGrouped(input, tmpDir);

    expect(results[0].category).toBe("shoes");
    expect(results[0].parentFolder).toBe("thumbnail");

    const json = JSON.parse(fs.readFileSync(results[0].filePath, "utf-8"));
    expect(json.attributes).toContainEqual({ trait_type: "category", value: "shoes" });
    expect(json.attributes).toContainEqual({
      trait_type: "image_type",
      value: "thumbnail",
    });
    expect(json.attributes).toContainEqual({
      trait_type: "rarity",
      value: "common",
    });
  });

  it("resolves rarity from images/rarity.json for flat files", () => {
    const imagesDir = path.join(tmpDir, "images");
    fs.mkdirSync(imagesDir, { recursive: true });
    fs.writeFileSync(
      path.join(imagesDir, "rarity.json"),
      JSON.stringify({
        rare: { avatar: ["shoes1"] },
      })
    );

    const input: GroupedUploadResults = {
      groups: [
        {
          groupName: "avatar_shoes",
          groupId: "g1",
          parentFolder: "avatar",
          category: "shoes",
          items: [
            { name: "shoes1.png", type: "file", cid: "QmS1", ipfsUrl: "ipfs://QmS1", fileId: "f1" },
          ],
        },
      ],
      totalItems: 1,
      totalGroups: 1,
    };

    const out = path.join(tmpDir, "meta");
    const results = generateMetadataFromGrouped(input, out, imagesDir);

    const json = JSON.parse(fs.readFileSync(results[0].filePath, "utf-8"));
    expect(json.attributes).toContainEqual({ trait_type: "rarity", value: "rare" });
  });

  it("applies folder-level rarity to all children from rarity.json", () => {
    const imagesDir = path.join(tmpDir, "images");
    fs.mkdirSync(imagesDir, { recursive: true });
    fs.writeFileSync(
      path.join(imagesDir, "rarity.json"),
      JSON.stringify({
        rare: { avatar: ["skin2"] },
      })
    );

    const input: GroupedUploadResults = {
      groups: [
        {
          groupName: "avatar_skin",
          groupId: "g1",
          parentFolder: "avatar",
          category: "skin",
          items: [
            {
              name: "skin2",
              type: "folder",
              cid: "QmSkin2",
              ipfsUrl: "ipfs://QmSkin2",
              fileId: "d1",
              children: ["variantA.png"],
            },
          ],
        },
      ],
      totalItems: 1,
      totalGroups: 1,
    };

    const out = path.join(tmpDir, "meta");
    const results = generateMetadataFromGrouped(input, out, imagesDir);

    const json = JSON.parse(fs.readFileSync(results[0].filePath, "utf-8"));
    expect(json.attributes).toContainEqual({ trait_type: "rarity", value: "rare" });
  });
});
