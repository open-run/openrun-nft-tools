import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import fs from "fs";
import path from "path";
import os from "os";
import { Command } from "commander";
import type { GroupMetadataResult, NftWithTokens } from "../types";

vi.mock("../services/dbService", () => ({
  ensureTable: vi.fn(),
  insertBatchNfts: vi.fn(),
  closePool: vi.fn(),
}));

vi.mock("../utils/mergeRecords", () => ({
  mergeMetadataToRecords: vi.fn(),
}));

describe("sync-db command", () => {
  let tmpDir: string;
  const originalCwd = process.cwd();
  let mockExit: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    vi.resetModules();
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "sync-db-test-"));
    process.chdir(tmpDir);
    vi.spyOn(console, "log").mockImplementation(() => {});
    vi.spyOn(console, "error").mockImplementation(() => {});
    mockExit = vi.spyOn(process, "exit").mockImplementation(() => {
      throw new Error("process.exit");
    });
  });

  afterEach(() => {
    process.chdir(originalCwd);
    fs.rmSync(tmpDir, { recursive: true, force: true });
    vi.restoreAllMocks();
  });

  async function setup(mergedRecords: NftWithTokens[] = []) {
    const dbSvc = await import("../services/dbService");
    const mergeModule = await import("../utils/mergeRecords");
    const mod = await import("./syncDb");
    const mockEnsureTable = vi.mocked(dbSvc.ensureTable);
    const mockInsertBatchNfts = vi.mocked(dbSvc.insertBatchNfts);
    const mockClosePool = vi.mocked(dbSvc.closePool);
    const mockMerge = vi.mocked(mergeModule.mergeMetadataToRecords);
    mockEnsureTable.mockResolvedValue();
    mockInsertBatchNfts.mockResolvedValue(mergedRecords.length);
    mockClosePool.mockResolvedValue();
    mockMerge.mockReturnValue(mergedRecords);
    return {
      cmd: mod.syncDbCommand,
      mockEnsureTable,
      mockInsertBatchNfts,
      mockClosePool,
      mockMerge,
    };
  }

  async function runCommand(cmd: Command, ...args: string[]) {
    const parent = new Command();
    parent.addCommand(cmd);
    return parent.parseAsync(["node", "test", "sync-db", ...args]);
  }

  function setupOutputFiles(metadataResults: GroupMetadataResult[]) {
    const outputDir = path.join(tmpDir, "output");
    fs.mkdirSync(outputDir, { recursive: true });
    fs.writeFileSync(
      path.join(outputDir, "metadata-results.json"),
      JSON.stringify(metadataResults)
    );
  }

  const sampleMergedRecords: NftWithTokens[] = [
    {
      nft: {
        name: "shoes1",
        category: "shoes",
        rarity: "common",
        thumbnailCid: "QmThumb1",
        thumbnailFile: null,
        avatarCid: "QmAvatar1",
        avatarFile: null,
        avatar2Cid: null,
        avatar2File: null,
      },
      tokens: [
        { tokenId: BigInt("0xabc123"), imageRole: "thumbnail" },
        { tokenId: BigInt("0xabc456"), imageRole: "avatar" },
      ],
    },
  ];

  const sampleMetadataResults: GroupMetadataResult[] = [
    {
      name: "shoes1",
      nameHash: "abc123",
      fileName: "abc123.json",
      filePath: "/tmp/abc123.json",
      imageCID: "QmAvatar1",
      category: "shoes",
      parentFolder: "avatar",
    },
    {
      name: "shoes1",
      nameHash: "abc321",
      fileName: "abc321.json",
      filePath: "/tmp/abc321.json",
      imageCID: "QmThumb1",
      category: "shoes",
      parentFolder: "thumbnail",
    },
  ];

  it("should exit with error when metadata-results.json is missing", async () => {
    const { cmd } = await setup();
    await expect(runCommand(cmd)).rejects.toThrow("process.exit");
    expect(mockExit).toHaveBeenCalledWith(1);
  });

  it("should call mergeMetadataToRecords with metadata results", async () => {
    const { cmd, mockMerge } = await setup(sampleMergedRecords);
    setupOutputFiles(sampleMetadataResults);

    await runCommand(cmd);

    expect(mockMerge).toHaveBeenCalledWith(sampleMetadataResults);
  });

  it("should sync merged records to database", async () => {
    const { cmd, mockEnsureTable, mockInsertBatchNfts } = await setup(sampleMergedRecords);
    setupOutputFiles(sampleMetadataResults);

    await runCommand(cmd);

    expect(mockEnsureTable).toHaveBeenCalled();
    expect(mockInsertBatchNfts).toHaveBeenCalledWith(sampleMergedRecords);
  });

  it("should sync multiple merged records", async () => {
    const multiRecords: NftWithTokens[] = [
      {
        nft: {
          name: "shoes1",
          category: "shoes",
          rarity: "common",
          thumbnailCid: "QmThumb1",
          thumbnailFile: null,
          avatarCid: "QmAvatar1",
          avatarFile: null,
          avatar2Cid: null,
          avatar2File: null,
        },
        tokens: [
          { tokenId: BigInt("0xabc123"), imageRole: "thumbnail" },
          { tokenId: BigInt("0xabc456"), imageRole: "avatar" },
        ],
      },
      {
        nft: {
          name: "hat1",
          category: "head_acc",
          rarity: "rare",
          thumbnailCid: "QmThumb2",
          thumbnailFile: null,
          avatarCid: "QmAvatar2",
          avatarFile: null,
          avatar2Cid: null,
          avatar2File: null,
        },
        tokens: [
          { tokenId: BigInt("0xdef123"), imageRole: "thumbnail" },
          { tokenId: BigInt("0xdef456"), imageRole: "avatar" },
        ],
      },
    ];
    const multiResults: GroupMetadataResult[] = [
      { name: "shoes1", nameHash: "abc123", fileName: "abc123.json", filePath: "/tmp/abc123.json", imageCID: "QmAvatar1", category: "shoes", parentFolder: "avatar" },
      { name: "shoes1", nameHash: "abc321", fileName: "abc321.json", filePath: "/tmp/abc321.json", imageCID: "QmThumb1", category: "shoes", parentFolder: "thumbnail" },
      { name: "hat1", nameHash: "def456", fileName: "def456.json", filePath: "/tmp/def456.json", imageCID: "QmAvatar2", category: "headAcc", parentFolder: "avatar" },
      { name: "hat1", nameHash: "def654", fileName: "def654.json", filePath: "/tmp/def654.json", imageCID: "QmThumb2", category: "headAcc", parentFolder: "thumbnail" },
    ];
    const { cmd, mockInsertBatchNfts } = await setup(multiRecords);
    setupOutputFiles(multiResults);

    await runCommand(cmd);

    expect(mockInsertBatchNfts).toHaveBeenCalledWith(multiRecords);
  });

  it("should always close the pool even on error", async () => {
    const { cmd, mockInsertBatchNfts, mockClosePool } = await setup(sampleMergedRecords);
    setupOutputFiles(sampleMetadataResults);
    mockInsertBatchNfts.mockRejectedValue(new Error("DB error"));

    await expect(runCommand(cmd)).rejects.toThrow("DB error");

    expect(mockClosePool).toHaveBeenCalled();
  });
});
