import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import fs from "fs";
import path from "path";
import os from "os";
import { Command } from "commander";
import type { GroupedUploadResults, GroupMetadataResult, NftWithTokens } from "../types";

vi.mock("../utils/confirm", () => ({
  confirm: vi.fn().mockResolvedValue(true),
}));

vi.mock("../services/swarmService", () => ({
  uploadImagesGrouped: vi.fn(),
  uploadMetadataFolder: vi.fn(),
}));

vi.mock("../services/metadataService", () => ({
  generateMetadataFromGrouped: vi.fn(),
}));

vi.mock("../services/contractService", () => ({
  setBaseURI: vi.fn(),
  mintBatchTokens: vi.fn(),
}));

vi.mock("../services/dbService", () => ({
  ensureTable: vi.fn(),
  insertBatchNfts: vi.fn(),
  closePool: vi.fn(),
}));

vi.mock("../utils/mergeRecords", () => ({
  mergeMetadataToRecords: vi.fn(),
}));

vi.mock("../config", () => ({
  config: {
    swarmBeeApiUrl: "http://test:1633",
    swarmStampBatchId: "deadbeef",
    swarmGatewayUrl: "https://gw.test",
    imagesDir: "./images",
    metadataBaseName: "TestNFT",
    metadataBaseDescription: "Test description",
    contractAddress: "0xContract123",
  },
}));

const groupedUploadResults: GroupedUploadResults = {
  groups: [
    {
      groupName: "avatar_bodyAcc",
      parentFolder: "avatar",
      category: "bodyAcc",
      items: [
        { name: "shoes1.png", dir: "", ref: "QmImg1", url: "https://gw.test/bzz/QmImg1" },
        { name: "hat1.png", dir: "", ref: "QmImg2", url: "https://gw.test/bzz/QmImg2" },
      ],
    },
  ],
  totalItems: 2,
  totalGroups: 1,
};

const SHOES1_HASH = "4367121528646028551906456086985846910962781242744263025553157907032564935832";
const HAT1_HASH = "9461609608172118665651777138702215280681454915517173378429749245000416151811";

const metadataResults: GroupMetadataResult[] = [
  { name: "shoes1", nameHash: SHOES1_HASH, fileName: `${SHOES1_HASH}.json`, filePath: `/tmp/${SHOES1_HASH}.json`, imageRef: "QmImg1", category: "bodyAcc", parentFolder: "avatar" },
  { name: "shoes1", nameHash: SHOES1_HASH, fileName: `${SHOES1_HASH}.json`, filePath: `/tmp/${SHOES1_HASH}.json`, imageRef: "QmThumb1", category: "bodyAcc", parentFolder: "thumbnail" },
  { name: "hat1", nameHash: HAT1_HASH, fileName: `${HAT1_HASH}.json`, filePath: `/tmp/${HAT1_HASH}.json`, imageRef: "QmImg2", category: "bodyAcc", parentFolder: "avatar" },
  { name: "hat1", nameHash: HAT1_HASH, fileName: `${HAT1_HASH}.json`, filePath: `/tmp/${HAT1_HASH}.json`, imageRef: "QmThumb2", category: "bodyAcc", parentFolder: "thumbnail" },
];

const mergedRecords: NftWithTokens[] = [
  {
    nft: {
      name: "shoes1",
      category: "body_acc",
      rarity: "common",
      thumbnailRef: "QmThumb1",
      avatarRef: "QmImg1",
      avatar2Ref: null,
    },
    tokens: [
      { tokenId: BigInt(SHOES1_HASH), imageRole: "thumbnail" },
      { tokenId: BigInt(SHOES1_HASH), imageRole: "avatar" },
    ],
  },
  {
    nft: {
      name: "hat1",
      category: "body_acc",
      rarity: "common",
      thumbnailRef: "QmThumb2",
      avatarRef: "QmImg2",
      avatar2Ref: null,
    },
    tokens: [
      { tokenId: BigInt(HAT1_HASH), imageRole: "thumbnail" },
      { tokenId: BigInt(HAT1_HASH), imageRole: "avatar" },
    ],
  },
];

describe("pipeline command", () => {
  let tmpDir: string;
  const originalCwd = process.cwd();

  beforeEach(() => {
    vi.resetModules();
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "pipeline-test-"));
    process.chdir(tmpDir);
    vi.spyOn(console, "log").mockImplementation(() => {});
    vi.spyOn(console, "error").mockImplementation(() => {});
  });

  afterEach(() => {
    process.chdir(originalCwd);
    fs.rmSync(tmpDir, { recursive: true, force: true });
    vi.restoreAllMocks();
  });

  async function setup() {
    const swarm = await import("../services/swarmService");
    const metaSvc = await import("../services/metadataService");
    const contractSvc = await import("../services/contractService");
    const dbSvc = await import("../services/dbService");
    const confirmMod = await import("../utils/confirm");
    const mergeRecordsMod = await import("../utils/mergeRecords");
    const mod = await import("./pipeline");

    vi.mocked(confirmMod.confirm).mockResolvedValue(true);

    const mockMintBatchTokens = vi.mocked(contractSvc.mintBatchTokens);
    mockMintBatchTokens.mockResolvedValue({
      txHash: "0xMintTx",
      tokenIds: [
        BigInt(SHOES1_HASH),
        BigInt(SHOES1_HASH),
        BigInt(HAT1_HASH),
        BigInt(HAT1_HASH),
      ],
    });

    const mocks = {
      mockUploadImagesGrouped: vi.mocked(swarm.uploadImagesGrouped),
      mockUploadMetadataFolder: vi.mocked(swarm.uploadMetadataFolder),
      mockGenerateMetadataFromGrouped: vi.mocked(metaSvc.generateMetadataFromGrouped),
      mockSetBaseURI: vi.mocked(contractSvc.setBaseURI),
      mockMintBatchTokens,
      mockEnsureTable: vi.mocked(dbSvc.ensureTable),
      mockInsertBatchNfts: vi.mocked(dbSvc.insertBatchNfts),
      mockClosePool: vi.mocked(dbSvc.closePool),
      mockMergeMetadataToRecords: vi.mocked(mergeRecordsMod.mergeMetadataToRecords),
    };

    mocks.mockUploadImagesGrouped.mockResolvedValue(groupedUploadResults);
    mocks.mockGenerateMetadataFromGrouped.mockReturnValue(metadataResults);
    mocks.mockUploadMetadataFolder.mockResolvedValue("QmMetaCID");
    mocks.mockSetBaseURI.mockResolvedValue("0xBaseUriTx");
    mocks.mockEnsureTable.mockResolvedValue();
    mocks.mockInsertBatchNfts.mockResolvedValue(2);
    mocks.mockClosePool.mockResolvedValue();
    mocks.mockMergeMetadataToRecords.mockReturnValue(mergedRecords);

    return { cmd: mod.pipelineCommand, ...mocks };
  }

  async function runCommand(cmd: Command, ...args: string[]) {
    const parent = new Command();
    parent.addCommand(cmd);
    return parent.parseAsync(["node", "test", "pipeline", ...args]);
  }

  it("should run all pipeline steps in order with confirmation", async () => {
    const s = await setup();

    await runCommand(s.cmd, "--dir", "./test-images", "--to", "0xRecipient");

    expect(s.mockUploadImagesGrouped).toHaveBeenCalledWith("./test-images");
    expect(s.mockGenerateMetadataFromGrouped).toHaveBeenCalledWith(
      groupedUploadResults,
      "./output/metadata",
      "./test-images"
    );
    expect(s.mockUploadMetadataFolder).toHaveBeenCalledWith("./output/metadata");
    expect(s.mockSetBaseURI).toHaveBeenCalledWith("https://gw.test/bzz/QmMetaCID/");
    expect(s.mockMintBatchTokens).toHaveBeenCalledWith(
      "0xRecipient",
      [BigInt(SHOES1_HASH), BigInt(SHOES1_HASH), BigInt(HAT1_HASH), BigInt(HAT1_HASH)],
      [1, 1, 1, 1]
    );
    expect(s.mockMergeMetadataToRecords).toHaveBeenCalledWith(metadataResults);
    expect(s.mockEnsureTable).toHaveBeenCalled();
    expect(s.mockInsertBatchNfts).toHaveBeenCalledWith(mergedRecords);
    expect(s.mockClosePool).toHaveBeenCalled();
  });

  it("should skip database sync when --skip-db is set", async () => {
    const s = await setup();
    await runCommand(s.cmd, "--skip-db", "--to", "0xRecipient");

    expect(s.mockEnsureTable).not.toHaveBeenCalled();
    expect(s.mockInsertBatchNfts).not.toHaveBeenCalled();
    expect(s.mockClosePool).not.toHaveBeenCalled();
  });

  it("should skip setting baseURI when --skip-base-uri is set", async () => {
    const s = await setup();
    await runCommand(s.cmd, "--skip-base-uri", "--to", "0xRecipient");

    expect(s.mockSetBaseURI).not.toHaveBeenCalled();
    expect(s.mockUploadImagesGrouped).toHaveBeenCalled();
  });

  it("should skip minting when --skip-mint is set", async () => {
    const s = await setup();
    await runCommand(s.cmd, "--skip-mint", "--to", "0xRecipient");
    expect(s.mockMintBatchTokens).not.toHaveBeenCalled();
    expect(s.mockUploadImagesGrouped).toHaveBeenCalled();
  });

  it("should save intermediate output files", async () => {
    const s = await setup();
    await runCommand(s.cmd, "--skip-db", "--to", "0xRecipient");

    const outputDir = path.join(tmpDir, "output");
    expect(fs.existsSync(path.join(outputDir, "grouped-upload-results.json"))).toBe(true);
    expect(fs.existsSync(path.join(outputDir, "metadata-results.json"))).toBe(true);
    expect(fs.existsSync(path.join(outputDir, "metadata-ref.txt"))).toBe(true);
    expect(fs.existsSync(path.join(outputDir, "mint-result.json"))).toBe(true);
  });

  it("should stop pipeline when user declines confirmation", async () => {
    const s = await setup();
    const confirmMod = await import("../utils/confirm");
    vi.mocked(confirmMod.confirm).mockResolvedValue(false);

    await runCommand(s.cmd, "--to", "0xRecipient");

    // Upload runs, but metadata generation should not since user declined
    expect(s.mockUploadImagesGrouped).toHaveBeenCalled();
    expect(s.mockGenerateMetadataFromGrouped).not.toHaveBeenCalled();
  });
});
