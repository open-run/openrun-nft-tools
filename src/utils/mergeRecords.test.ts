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
      image: "ipfs://QmTest/",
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
      imageCID?: string;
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
      imageCID: opts.imageCID ?? `Qm${parentFolder}CID`,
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
        imageCID: "QmAvatar1",
        filePath: avatarPath,
      }),
      makeEntry("shoes1", "thumbnail", {
        nameHash: "789012",
        imageCID: "QmThumb1",
        filePath: thumbnailPath,
      }),
    ];

    const results = mergeMetadataToRecords(entries);

    expect(results).toHaveLength(1);
    expect(results[0].nft).toEqual({
      name: "shoes1",
      category: "body_acc",
      rarity: "common",
      thumbnailCid: "QmThumb1",
      thumbnailFile: null,
      avatarCid: "QmAvatar1",
      avatarFile: null,
      avatar2Cid: null,
      avatar2File: null,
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
      makeEntry("shoes1", "avatar", { nameHash: "111111", imageCID: "QmAv1", category: "bodyAcc", filePath: path1 }),
      makeEntry("shoes1", "thumbnail", { nameHash: "333333", imageCID: "QmTh1", category: "bodyAcc", filePath: path2 }),
      makeEntry("hat1", "avatar", { nameHash: "222222", imageCID: "QmAv2", category: "headAcc", filePath: path3 }),
      makeEntry("hat1", "thumbnail", { nameHash: "444444", imageCID: "QmTh2", category: "headAcc", filePath: path4 }),
    ];

    const results = mergeMetadataToRecords(entries);

    expect(results).toHaveLength(2);
    expect(results[0].nft).toMatchObject({
      name: "shoes1",
      category: "body_acc",
      rarity: "rare",
      avatarCid: "QmAv1",
      thumbnailCid: "QmTh1",
    });
    expect(results[1].nft).toMatchObject({
      name: "hat1",
      category: "head_acc",
      rarity: "epic",
      avatarCid: "QmAv2",
      thumbnailCid: "QmTh2",
    });
  });

  it("should handle orphan with only avatar (no thumbnail) — thumbnailCid is null", () => {
    const avatarPath = writeMetadataJson(tmpDir, "100001");

    const entries: GroupMetadataResult[] = [
      makeEntry("lonely", "avatar", { nameHash: "100001", imageCID: "QmOnlyAvatar", filePath: avatarPath }),
    ];

    const results = mergeMetadataToRecords(entries);

    expect(results).toHaveLength(1);
    expect(results[0].nft).toMatchObject({
      name: "lonely",
      avatarCid: "QmOnlyAvatar",
      thumbnailCid: null,
    });
    expect(results[0].tokens).toHaveLength(1);
    expect(results[0].tokens[0].imageRole).toBe("avatar");
    expect(console.warn).toHaveBeenCalled();
  });

  it("should handle orphan with only thumbnail (no avatar) — avatarCid is null", () => {
    const thumbPath = writeMetadataJson(tmpDir, "100002");

    const entries: GroupMetadataResult[] = [
      makeEntry("solo", "thumbnail", { nameHash: "100002", imageCID: "QmOnlyThumb", filePath: thumbPath }),
    ];

    const results = mergeMetadataToRecords(entries);

    expect(results).toHaveLength(1);
    expect(results[0].nft).toMatchObject({
      name: "solo",
      avatarCid: null,
      thumbnailCid: "QmOnlyThumb",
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
      makeEntry("앞_노란색 단발헤어", "avatar", { nameHash: "800001", imageCID: "QmFolder/앞_노란색 단발헤어.png", category: "hair", filePath: frontPath }),
      makeEntry("뒤_노란색 단발헤어", "avatar", { nameHash: "800002", imageCID: "QmFolder/뒤_노란색 단발헤어.png", category: "hair", filePath: backPath }),
    ];

    const results = mergeMetadataToRecords(entries);

    expect(results).toHaveLength(1);
    expect(results[0].nft).toMatchObject({
      name: "노란색 단발헤어",
      category: "hair",
      avatarCid: "QmFolder",
      avatarFile: "앞_노란색 단발헤어.png",
      avatar2Cid: "QmFolder",
      avatar2File: "뒤_노란색 단발헤어.png",
      thumbnailCid: null,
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

  it("should split folder CID/filename correctly", () => {
    const fp = writeMetadataJson(tmpDir, "900001");

    const entries: GroupMetadataResult[] = [
      makeEntry("옷1-1", "avatar", { nameHash: "900001", imageCID: "QmFolderCID/옷1-1.png", category: "top", filePath: fp }),
    ];

    const results = mergeMetadataToRecords(entries);
    expect(results[0].nft.avatarCid).toBe("QmFolderCID");
    expect(results[0].nft.avatarFile).toBe("옷1-1.png");
  });

  it("should set filename to null for direct file CIDs", () => {
    const fp = writeMetadataJson(tmpDir, "900002");

    const entries: GroupMetadataResult[] = [
      makeEntry("skin1", "avatar", { nameHash: "900002", imageCID: "QmDirectCID", category: "skin", filePath: fp }),
    ];

    const results = mergeMetadataToRecords(entries);
    expect(results[0].nft.avatarCid).toBe("QmDirectCID");
    expect(results[0].nft.avatarFile).toBeNull();
  });

  it("should return empty array for empty input", () => {
    const results = mergeMetadataToRecords([]);
    expect(results).toEqual([]);
  });
});
