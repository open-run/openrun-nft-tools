import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import fs from "fs";
import path from "path";
import os from "os";
import { keccak256, toUtf8Bytes } from "ethers";
import type { GroupedUploadResults } from "../types";
import { generateMetadataFromGrouped } from "./metadataService";
import { swarmBzzUrl } from "../utils/swarmUrl";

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
          parentFolder: "avatar",
          category: "bodyAcc",
          items: [
            { name: "shoes1.png", dir: "", ref: "RefShoes1", url: "https://gw.test/bzz/RefShoes1" },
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

  it("should generate one metadata per item", () => {
    const input: GroupedUploadResults = {
      groups: [
        {
          groupName: "avatar_bodyAcc",
          parentFolder: "avatar",
          category: "bodyAcc",
          items: [
            { name: "flag.png", dir: "", ref: "RefFlag", url: "https://gw.test/bzz/RefFlag" },
            { name: "shield.png", dir: "", ref: "RefShield", url: "https://gw.test/bzz/RefShield" },
          ],
        },
      ],
      totalItems: 2,
      totalGroups: 1,
    };

    const results = generateMetadataFromGrouped(input, tmpDir);

    expect(results).toHaveLength(2);
    expect(results[0].name).toBe("flag");
    expect(results[0].imageRef).toBe("RefFlag");
    expect(results[1].name).toBe("shield");
    expect(results[1].imageRef).toBe("RefShield");

    // Check written JSON
    const json = JSON.parse(fs.readFileSync(results[0].filePath, "utf-8"));
    expect(json.image).toBe(swarmBzzUrl("RefFlag"));
    expect(json.attributes).toContainEqual({
      trait_type: "image_type",
      value: "avatar",
    });
    expect(json.attributes).toContainEqual({
      trait_type: "rarity",
      value: "common",
    });
  });

  it("should treat items from nested subfolders the same as flat items", () => {
    const input: GroupedUploadResults = {
      groups: [
        {
          groupName: "avatar_face",
          parentFolder: "avatar",
          category: "face",
          items: [
            { name: "eyes.png", dir: "face1", ref: "RefEyes", url: "https://gw.test/bzz/RefEyes" },
            { name: "mouth.png", dir: "face1", ref: "RefMouth", url: "https://gw.test/bzz/RefMouth" },
          ],
        },
      ],
      totalItems: 2,
      totalGroups: 1,
    };

    const results = generateMetadataFromGrouped(input, tmpDir);

    expect(results).toHaveLength(2);
    expect(results[0].name).toBe("eyes");
    expect(results[0].imageRef).toBe("RefEyes");
    const eyesJson = JSON.parse(fs.readFileSync(results[0].filePath, "utf-8"));
    expect(eyesJson.image).toBe(swarmBzzUrl("RefEyes"));
    expect(eyesJson.name).toBe("eyes");

    // tokenId derives from the basename, not the subfolder
    const expectedHash = BigInt(keccak256(toUtf8Bytes("avatar/eyes"))).toString();
    expect(results[0].nameHash).toBe(expectedHash);
  });

  it("should set correct category and parentFolder from group", () => {
    const input: GroupedUploadResults = {
      groups: [
        {
          groupName: "thumbnail_shoes",
          parentFolder: "thumbnail",
          category: "shoes",
          items: [
            { name: "boot.png", dir: "", ref: "RefBoot", url: "https://gw.test/bzz/RefBoot" },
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

  it("resolves rarity from images/rarity.json by file base name", () => {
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
          parentFolder: "avatar",
          category: "shoes",
          items: [
            { name: "shoes1.png", dir: "", ref: "RefS1", url: "https://gw.test/bzz/RefS1" },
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

  it("resolves rarity by subfolder name for nested items (rarity.json keys folders)", () => {
    const imagesDir = path.join(tmpDir, "images");
    fs.mkdirSync(imagesDir, { recursive: true });
    fs.writeFileSync(
      path.join(imagesDir, "rarity.json"),
      JSON.stringify({
        rare: { thumbnail: ["top2"] },
      })
    );

    const input: GroupedUploadResults = {
      groups: [
        {
          groupName: "thumbnail_top",
          parentFolder: "thumbnail",
          category: "top",
          items: [
            { name: "옷2-1.png", dir: "top2", ref: "RefT21", url: "https://gw.test/bzz/RefT21" },
            { name: "옷2-2.png", dir: "top2", ref: "RefT22", url: "https://gw.test/bzz/RefT22" },
          ],
        },
      ],
      totalItems: 2,
      totalGroups: 1,
    };

    const out = path.join(tmpDir, "meta");
    const results = generateMetadataFromGrouped(input, out, imagesDir);

    for (const r of results) {
      const json = JSON.parse(fs.readFileSync(r.filePath, "utf-8"));
      expect(json.attributes).toContainEqual({ trait_type: "rarity", value: "rare" });
    }
  });

  it("resolves rarity when rarity.json keys are NFC but filenames are NFD (macOS)", () => {
    const imagesDir = path.join(tmpDir, "images");
    fs.mkdirSync(imagesDir, { recursive: true });
    const nfcKey = "네온옐로우반바지"; // human-edited JSON is NFC
    fs.writeFileSync(
      path.join(imagesDir, "rarity.json"),
      JSON.stringify({ rare: { avatar: [nfcKey] } })
    );

    const nfdName = nfcKey.normalize("NFD"); // macOS filesystem names are NFD
    expect(nfdName).not.toBe(nfcKey); // sanity: the encodings differ
    const input: GroupedUploadResults = {
      groups: [
        {
          groupName: "avatar_pants",
          parentFolder: "avatar",
          category: "pants",
          items: [
            { name: `${nfdName}.png`, dir: "", ref: "RefP", url: "https://gw.test/bzz/RefP" },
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

  it("prefers file-level rarity over subfolder rarity when both are keyed", () => {
    const imagesDir = path.join(tmpDir, "images");
    fs.mkdirSync(imagesDir, { recursive: true });
    fs.writeFileSync(
      path.join(imagesDir, "rarity.json"),
      JSON.stringify({
        epic: { avatar: ["special"] },
        rare: { avatar: ["pack1"] },
      })
    );

    const input: GroupedUploadResults = {
      groups: [
        {
          groupName: "avatar_misc",
          parentFolder: "avatar",
          category: "misc",
          items: [
            { name: "special.png", dir: "pack1", ref: "RefSp", url: "https://gw.test/bzz/RefSp" },
            { name: "plain.png", dir: "pack1", ref: "RefPl", url: "https://gw.test/bzz/RefPl" },
          ],
        },
      ],
      totalItems: 2,
      totalGroups: 1,
    };

    const out = path.join(tmpDir, "meta");
    const results = generateMetadataFromGrouped(input, out, imagesDir);

    const specialJson = JSON.parse(fs.readFileSync(results[0].filePath, "utf-8"));
    expect(specialJson.attributes).toContainEqual({ trait_type: "rarity", value: "epic" });

    const plainJson = JSON.parse(fs.readFileSync(results[1].filePath, "utf-8"));
    expect(plainJson.attributes).toContainEqual({ trait_type: "rarity", value: "rare" });
  });
});
