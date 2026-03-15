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
      description: "bodyAcc 파츠입니다.",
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
    const hash = opts.nameHash ?? "abc123";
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

  it("should merge avatar and thumbnail entries with the same name into one record", () => {
    const avatarPath = writeMetadataJson(tmpDir, "abc123", {
      description: "bodyAcc 파츠입니다.",
      attributes: [
        { trait_type: "category", value: "bodyAcc" },
        { trait_type: "rarity", value: "common" },
      ],
    });
    const thumbnailPath = writeMetadataJson(tmpDir, "abc123-thumb", {
      description: "bodyAcc 파츠입니다.",
      attributes: [
        { trait_type: "category", value: "bodyAcc" },
        { trait_type: "rarity", value: "common" },
      ],
    });

    const entries: GroupMetadataResult[] = [
      makeEntry("shoes1", "avatar", {
        nameHash: "abc123",
        imageCID: "QmAvatar1",
        filePath: avatarPath,
      }),
      makeEntry("shoes1", "thumbnail", {
        nameHash: "abc123",
        imageCID: "QmThumb1",
        filePath: thumbnailPath,
      }),
    ];

    const records = mergeMetadataToRecords(entries);

    expect(records).toHaveLength(1);
    expect(records[0]).toEqual({
      tokenId: BigInt("0xabc123"),
      name: "shoes1",
      description: "bodyAcc 파츠입니다.",
      category: "body_acc",
      rarity: "common",
      avatarCid: "QmAvatar1",
      thumbnailCid: "QmThumb1",
    });
  });

  it("should merge multiple pairs correctly", () => {
    const path1 = writeMetadataJson(tmpDir, "aaa111", {
      attributes: [
        { trait_type: "category", value: "bodyAcc" },
        { trait_type: "rarity", value: "rare" },
      ],
    });
    const path2 = writeMetadataJson(tmpDir, "aaa111-thumb");
    const path3 = writeMetadataJson(tmpDir, "bbb222", {
      attributes: [
        { trait_type: "category", value: "headAcc" },
        { trait_type: "rarity", value: "epic" },
      ],
    });
    const path4 = writeMetadataJson(tmpDir, "bbb222-thumb");

    const entries: GroupMetadataResult[] = [
      makeEntry("shoes1", "avatar", { nameHash: "aaa111", imageCID: "QmAv1", category: "bodyAcc", filePath: path1 }),
      makeEntry("shoes1", "thumbnail", { nameHash: "aaa111", imageCID: "QmTh1", category: "bodyAcc", filePath: path2 }),
      makeEntry("hat1", "avatar", { nameHash: "bbb222", imageCID: "QmAv2", category: "headAcc", filePath: path3 }),
      makeEntry("hat1", "thumbnail", { nameHash: "bbb222", imageCID: "QmTh2", category: "headAcc", filePath: path4 }),
    ];

    const records = mergeMetadataToRecords(entries);

    expect(records).toHaveLength(2);
    expect(records[0]).toMatchObject({
      name: "shoes1",
      category: "body_acc",
      rarity: "rare",
      avatarCid: "QmAv1",
      thumbnailCid: "QmTh1",
    });
    expect(records[1]).toMatchObject({
      name: "hat1",
      category: "head_acc",
      rarity: "epic",
      avatarCid: "QmAv2",
      thumbnailCid: "QmTh2",
    });
  });

  it("should handle orphan with only avatar (no thumbnail) — thumbnailCid is null", () => {
    const avatarPath = writeMetadataJson(tmpDir, "aaa001");

    const entries: GroupMetadataResult[] = [
      makeEntry("lonely", "avatar", { nameHash: "aaa001", imageCID: "QmOnlyAvatar", filePath: avatarPath }),
    ];

    const records = mergeMetadataToRecords(entries);

    expect(records).toHaveLength(1);
    expect(records[0]).toMatchObject({
      name: "lonely",
      avatarCid: "QmOnlyAvatar",
      thumbnailCid: null,
    });
    expect(console.warn).toHaveBeenCalled();
  });

  it("should handle orphan with only thumbnail (no avatar) — avatarCid is null", () => {
    const thumbPath = writeMetadataJson(tmpDir, "aaa002");

    const entries: GroupMetadataResult[] = [
      makeEntry("solo", "thumbnail", { nameHash: "aaa002", imageCID: "QmOnlyThumb", filePath: thumbPath }),
    ];

    const records = mergeMetadataToRecords(entries);

    expect(records).toHaveLength(1);
    expect(records[0]).toMatchObject({
      name: "solo",
      avatarCid: null,
      thumbnailCid: "QmOnlyThumb",
    });
    expect(console.warn).toHaveBeenCalled();
  });

  it("should convert camelCase category to snake_case", () => {
    const fp = writeMetadataJson(tmpDir, "ccc111", {
      attributes: [
        { trait_type: "category", value: "earAcc" },
        { trait_type: "rarity", value: "common" },
      ],
    });

    const entries: GroupMetadataResult[] = [
      makeEntry("earring1", "avatar", { nameHash: "ccc111", category: "earAcc", filePath: fp }),
    ];

    const records = mergeMetadataToRecords(entries);
    expect(records[0].category).toBe("ear_acc");
  });

  it("should keep simple category names unchanged", () => {
    const fp = writeMetadataJson(tmpDir, "ddd111", {
      attributes: [
        { trait_type: "category", value: "shoes" },
        { trait_type: "rarity", value: "common" },
      ],
    });

    const entries: GroupMetadataResult[] = [
      makeEntry("boot1", "avatar", { nameHash: "ddd111", category: "shoes", filePath: fp }),
    ];

    const records = mergeMetadataToRecords(entries);
    expect(records[0].category).toBe("shoes");
  });

  it("should read rarity from metadata JSON file", () => {
    const fp = writeMetadataJson(tmpDir, "eee111", {
      attributes: [
        { trait_type: "category", value: "face" },
        { trait_type: "rarity", value: "epic" },
      ],
    });

    const entries: GroupMetadataResult[] = [
      makeEntry("face1", "avatar", { nameHash: "eee111", category: "face", filePath: fp }),
    ];

    const records = mergeMetadataToRecords(entries);
    expect(records[0].rarity).toBe("epic");
  });

  it("should default rarity to 'common' when metadata file is missing", () => {
    const entries: GroupMetadataResult[] = [
      makeEntry("gone", "avatar", {
        nameHash: "fff111",
        filePath: "/nonexistent/fff111.json",
      }),
    ];

    const records = mergeMetadataToRecords(entries);
    expect(records[0].rarity).toBe("common");
    expect(console.warn).toHaveBeenCalled();
  });

  it("should read description from metadata JSON file", () => {
    const fp = writeMetadataJson(tmpDir, "aab111", {
      description: "Custom description",
    });

    const entries: GroupMetadataResult[] = [
      makeEntry("custom", "avatar", { nameHash: "aab111", filePath: fp }),
    ];

    const records = mergeMetadataToRecords(entries);
    expect(records[0].description).toBe("Custom description");
  });

  it("should return empty array for empty input", () => {
    const records = mergeMetadataToRecords([]);
    expect(records).toEqual([]);
  });
});
