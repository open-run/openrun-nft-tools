import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import fs from "fs";
import path from "path";
import os from "os";
import type { GroupMetadataResult } from "../types";

// Dynamic import so vi.resetModules works
let mergeMetadataToRecords: typeof import("./mergeRecords").mergeMetadataToRecords;

describe("mergeMetadataToRecords", () => {
  let tmpDir: string;

  beforeEach(async () => {
    vi.resetModules();
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "merge-test-"));
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const mod = await import("./mergeRecords");
    mergeMetadataToRecords = mod.mergeMetadataToRecords;
  });

  afterEach(() => {
    fs.rmSync(tmpDir, { recursive: true, force: true });
    vi.restoreAllMocks();
  });

  function writeMetadataJson(
    dir: string,
    hash: string,
    overrides: Record<string, unknown> = {}
  ): string {
    const filePath = path.join(dir, `${hash}.json`);
    const metadata = {
      name: "item",
      image: "https://gw.test/bzz/RefTest",
      attributes: [
        { trait_type: "category", value: "bodyAcc" },
        { trait_type: "rarity", value: "common" },
      ],
      ...overrides,
    };
    fs.writeFileSync(filePath, JSON.stringify(metadata));
    return filePath;
  }

  function makeEntry(
    name: string,
    parentFolder: "avatar" | "thumbnail",
    opts: {
      nameHash?: string;
      imageRef?: string;
      category?: string;
      filePath?: string;
    } = {}
  ): GroupMetadataResult {
    const hash = opts.nameHash ?? "123456";
    return {
      name,
      nameHash: hash,
      fileName: `${hash}.json`,
      filePath: opts.filePath ?? path.join(tmpDir, `${hash}.json`),
      imageRef: opts.imageRef ?? `Ref${parentFolder}`,
      category: opts.category ?? "bodyAcc",
      parentFolder,
    };
  }

  it("should merge avatar and thumbnail entries into one NftWithTokens", () => {
    const avatarPath = writeMetadataJson(tmpDir, "123456", {
      attributes: [
        { trait_type: "category", value: "bodyAcc" },
        { trait_type: "rarity", value: "common" },
      ],
    });
    const thumbnailPath = writeMetadataJson(tmpDir, "789012");

    const entries: GroupMetadataResult[] = [
      makeEntry("shoes1", "avatar", {
        nameHash: "123456",
        imageRef: "RefAvatar1",
        filePath: avatarPath,
      }),
      makeEntry("shoes1", "thumbnail", {
        nameHash: "789012",
        imageRef: "RefThumb1",
        filePath: thumbnailPath,
      }),
    ];

    const results = mergeMetadataToRecords(entries);

    expect(results).toHaveLength(1);
    expect(results[0].nft).toEqual({
      name: "shoes1",
      category: "body_acc",
      rarity: "common",
      thumbnailRef: "RefThumb1",
      avatarRef: "RefAvatar1",
      avatar2Ref: null,
    });
    expect(results[0].tokens).toHaveLength(2);
    expect(results[0].tokens).toEqual(
      expect.arrayContaining([
        { tokenId: BigInt("789012"), imageRole: "thumbnail" },
        { tokenId: BigInt("123456"), imageRole: "avatar" },
      ])
    );
  });

  it("should merge multiple pairs correctly", () => {
    const path1 = writeMetadataJson(tmpDir, "111111", {
      attributes: [
        { trait_type: "category", value: "bodyAcc" },
        { trait_type: "rarity", value: "rare" },
      ],
    });
    const path2 = writeMetadataJson(tmpDir, "aaa111-thumb");
    const path3 = writeMetadataJson(tmpDir, "222222", {
      attributes: [
        { trait_type: "category", value: "headAcc" },
        { trait_type: "rarity", value: "epic" },
      ],
    });
    const path4 = writeMetadataJson(tmpDir, "bbb222-thumb");

    const entries: GroupMetadataResult[] = [
      makeEntry("shoes1", "avatar", { nameHash: "111111", imageRef: "RefAv1", category: "bodyAcc", filePath: path1 }),
      makeEntry("shoes1", "thumbnail", { nameHash: "333333", imageRef: "RefTh1", category: "bodyAcc", filePath: path2 }),
      makeEntry("hat1", "avatar", { nameHash: "222222", imageRef: "RefAv2", category: "headAcc", filePath: path3 }),
      makeEntry("hat1", "thumbnail", { nameHash: "444444", imageRef: "RefTh2", category: "headAcc", filePath: path4 }),
    ];

    const results = mergeMetadataToRecords(entries);

    expect(results).toHaveLength(2);
    expect(results[0].nft).toMatchObject({
      name: "shoes1",
      category: "body_acc",
      rarity: "rare",
      avatarRef: "RefAv1",
      thumbnailRef: "RefTh1",
    });
    expect(results[1].nft).toMatchObject({
      name: "hat1",
      category: "head_acc",
      rarity: "epic",
      avatarRef: "RefAv2",
      thumbnailRef: "RefTh2",
    });
  });

  it("should handle orphan with only avatar (no thumbnail) — thumbnailRef is null", () => {
    const avatarPath = writeMetadataJson(tmpDir, "100001");

    const entries: GroupMetadataResult[] = [
      makeEntry("lonely", "avatar", { nameHash: "100001", imageRef: "RefOnlyAvatar", filePath: avatarPath }),
    ];

    const results = mergeMetadataToRecords(entries);

    expect(results).toHaveLength(1);
    expect(results[0].nft).toMatchObject({
      name: "lonely",
      avatarRef: "RefOnlyAvatar",
      thumbnailRef: null,
    });
    expect(results[0].tokens).toHaveLength(1);
    expect(results[0].tokens[0].imageRole).toBe("avatar");
    expect(console.warn).toHaveBeenCalled();
  });

  it("should handle orphan with only thumbnail (no avatar) — avatarRef is null", () => {
    const thumbPath = writeMetadataJson(tmpDir, "100002");

    const entries: GroupMetadataResult[] = [
      makeEntry("solo", "thumbnail", { nameHash: "100002", imageRef: "RefOnlyThumb", filePath: thumbPath }),
    ];

    const results = mergeMetadataToRecords(entries);

    expect(results).toHaveLength(1);
    expect(results[0].nft).toMatchObject({
      name: "solo",
      avatarRef: null,
      thumbnailRef: "RefOnlyThumb",
    });
    expect(results[0].tokens).toHaveLength(1);
    expect(results[0].tokens[0].imageRole).toBe("thumbnail");
    expect(console.warn).toHaveBeenCalled();
  });

  it("should convert camelCase category to snake_case", () => {
    const fp = writeMetadataJson(tmpDir, "300111", {
      attributes: [
        { trait_type: "category", value: "earAcc" },
        { trait_type: "rarity", value: "common" },
      ],
    });

    const entries: GroupMetadataResult[] = [
      makeEntry("earring1", "avatar", { nameHash: "300111", category: "earAcc", filePath: fp }),
    ];

    const results = mergeMetadataToRecords(entries);
    expect(results[0].nft.category).toBe("ear_acc");
  });

  it("should keep simple category names unchanged", () => {
    const fp = writeMetadataJson(tmpDir, "400111", {
      attributes: [
        { trait_type: "category", value: "shoes" },
        { trait_type: "rarity", value: "common" },
      ],
    });

    const entries: GroupMetadataResult[] = [
      makeEntry("boot1", "avatar", { nameHash: "400111", category: "shoes", filePath: fp }),
    ];

    const results = mergeMetadataToRecords(entries);
    expect(results[0].nft.category).toBe("shoes");
  });

  it("should read rarity from metadata JSON file", () => {
    const fp = writeMetadataJson(tmpDir, "500111", {
      attributes: [
        { trait_type: "category", value: "face" },
        { trait_type: "rarity", value: "epic" },
      ],
    });

    const entries: GroupMetadataResult[] = [
      makeEntry("face1", "avatar", { nameHash: "500111", category: "face", filePath: fp }),
    ];

    const results = mergeMetadataToRecords(entries);
    expect(results[0].nft.rarity).toBe("epic");
  });

  it("should default rarity to 'common' when metadata file is missing", () => {
    const entries: GroupMetadataResult[] = [
      makeEntry("gone", "avatar", {
        nameHash: "600111",
        filePath: "/nonexistent/fff111.json",
      }),
    ];

    const results = mergeMetadataToRecords(entries);
    expect(results[0].nft.rarity).toBe("common");
    expect(console.warn).toHaveBeenCalled();
  });

  it("should handle hair with 앞_/뒤_ avatar prefixes as front/back", () => {
    const frontPath = writeMetadataJson(tmpDir, "800001", {
      attributes: [
        { trait_type: "category", value: "hair" },
        { trait_type: "rarity", value: "common" },
      ],
    });
    const backPath = writeMetadataJson(tmpDir, "800002", {
      attributes: [
        { trait_type: "category", value: "hair" },
        { trait_type: "rarity", value: "common" },
      ],
    });

    const entries: GroupMetadataResult[] = [
      makeEntry("앞_노란색 단발헤어", "avatar", { nameHash: "800001", imageRef: "RefHairFront", category: "hair", filePath: frontPath }),
      makeEntry("뒤_노란색 단발헤어", "avatar", { nameHash: "800002", imageRef: "RefHairBack", category: "hair", filePath: backPath }),
    ];

    const results = mergeMetadataToRecords(entries);

    expect(results).toHaveLength(1);
    expect(results[0].nft).toMatchObject({
      name: "노란색 단발헤어",
      category: "hair",
      avatarRef: "RefHairFront",
      avatar2Ref: "RefHairBack",
      thumbnailRef: null,
    });
    expect(results[0].tokens).toHaveLength(2);
    expect(results[0].tokens).toEqual(
      expect.arrayContaining([
        { tokenId: BigInt("800001"), imageRole: "avatar" },
        { tokenId: BigInt("800002"), imageRole: "avatar_back" },
      ])
    );
    expect(console.warn).toHaveBeenCalled(); // no thumbnail warning
  });

  it("should return empty array for empty input", () => {
    const results = mergeMetadataToRecords([]);
    expect(results).toEqual([]);
  });
});
