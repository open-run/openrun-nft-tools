import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import fs from "fs";
import path from "path";
import os from "os";
import { Command } from "commander";
import { ethers } from "ethers";
import type { GroupMetadataResult } from "../types";

vi.mock("../services/contractService", () => ({
  mintToken: vi.fn(),
  mintBatchTokens: vi.fn(),
}));

vi.mock("../config", () => ({
  config: {},
}));

describe("mint-tokens command", () => {
  let tmpDir: string;
  const originalCwd = process.cwd();
  let mockExit: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    vi.resetModules();
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "mint-tokens-test-"));
    process.chdir(tmpDir);
    fs.mkdirSync(path.join(tmpDir, "output"), { recursive: true });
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

  async function setup() {
    const contractSvc = await import("../services/contractService");
    const mod = await import("./mintTokens");
    return {
      cmd: mod.mintTokensCommand,
      mockMintToken: vi.mocked(contractSvc.mintToken),
      mockMintBatchTokens: vi.mocked(contractSvc.mintBatchTokens),
    };
  }

  async function runCommand(cmd: Command, ...args: string[]) {
    const parent = new Command();
    parent.addCommand(cmd);
    return parent.parseAsync(["node", "test", "mint-tokens", ...args]);
  }

  function writeMetadataResults(items: GroupMetadataResult[]) {
    fs.writeFileSync(
      path.join(tmpDir, "output", "metadata-results.json"),
      JSON.stringify(items)
    );
  }

  function singleEntry(): GroupMetadataResult[] {
    return [
      {
        name: "shoes1",
        nameHash: "123456",
        fileName: "123456.json",
        filePath: "/tmp/123456.json",
        imageRef: "QmImg1",
        category: "bodyAcc",
        parentFolder: "avatar",
      },
      {
        name: "shoes1",
        nameHash: "654321",
        fileName: "654321.json",
        filePath: "/tmp/654321.json",
        imageRef: "QmImg1t",
        category: "bodyAcc",
        parentFolder: "thumbnail",
      },
    ];
  }

  function multipleEntries(): GroupMetadataResult[] {
    return [
      {
        name: "shoes1",
        nameHash: "123456",
        fileName: "123456.json",
        filePath: "/tmp/123456.json",
        imageRef: "QmImg1",
        category: "bodyAcc",
        parentFolder: "avatar",
      },
      {
        name: "shoes1",
        nameHash: "654321",
        fileName: "654321.json",
        filePath: "/tmp/654321.json",
        imageRef: "QmImg1t",
        category: "bodyAcc",
        parentFolder: "thumbnail",
      },
      {
        name: "hat1",
        nameHash: "789012",
        fileName: "789012.json",
        filePath: "/tmp/789012.json",
        imageRef: "QmImg2",
        category: "headAcc",
        parentFolder: "avatar",
      },
      {
        name: "hat1",
        nameHash: "210987",
        fileName: "210987.json",
        filePath: "/tmp/210987.json",
        imageRef: "QmImg2t",
        category: "headAcc",
        parentFolder: "thumbnail",
      },
    ];
  }

  it("should batch mint avatar+thumbnail tokens from metadata-results.json", async () => {
    const { cmd, mockMintToken, mockMintBatchTokens } = await setup();
    mockMintBatchTokens.mockResolvedValue({
      txHash: "0xpair",
      tokenIds: [BigInt("123456"), BigInt("654321")],
    });
    writeMetadataResults(singleEntry());

    await runCommand(cmd, "--to", "0xRecipient");

    expect(mockMintBatchTokens).toHaveBeenCalledWith(
      "0xRecipient",
      [BigInt("123456"), BigInt("654321")],
      [1, 1]
    );
    expect(mockMintToken).not.toHaveBeenCalled();
  });

  it("should batch mint all tokens from multiple pairs", async () => {
    const { cmd, mockMintToken, mockMintBatchTokens } = await setup();
    mockMintBatchTokens.mockResolvedValue({
      txHash: "0xbatch",
      tokenIds: [BigInt("123456"), BigInt("654321"), BigInt("789012"), BigInt("210987")],
    });
    writeMetadataResults(multipleEntries());

    await runCommand(cmd, "--to", "0xRecipient");

    expect(mockMintBatchTokens).toHaveBeenCalledWith(
      "0xRecipient",
      [BigInt("123456"), BigInt("654321"), BigInt("789012"), BigInt("210987")],
      [1, 1, 1, 1]
    );
    expect(mockMintToken).not.toHaveBeenCalled();
  });

  it("should accept --token-ids with hex values instead of reading metadata", async () => {
    const { cmd, mockMintBatchTokens } = await setup();
    mockMintBatchTokens.mockResolvedValue({
      txHash: "0xhextx",
      tokenIds: [BigInt("0xabc123"), BigInt("0xdef456")],
    });

    await runCommand(
      cmd,
      "--to",
      "0xRecipient",
      "--token-ids",
      "0xabc123,0xdef456",
          );

    expect(mockMintBatchTokens).toHaveBeenCalledWith(
      "0xRecipient",
      [BigInt("0xabc123"), BigInt("0xdef456")],
      [1, 1]
    );
  });

  it("should respect --amount option", async () => {
    const { cmd, mockMintBatchTokens } = await setup();
    mockMintBatchTokens.mockResolvedValue({
      txHash: "0xbatch",
      tokenIds: [BigInt("123456"), BigInt("654321"), BigInt("789012"), BigInt("210987")],
    });
    writeMetadataResults(multipleEntries());

    await runCommand(cmd, "--to", "0xRecipient", "--amount", "5");

    expect(mockMintBatchTokens).toHaveBeenCalledWith(
      "0xRecipient",
      [BigInt("123456"), BigInt("654321"), BigInt("789012"), BigInt("210987")],
      [5, 5, 5, 5]
    );
  });

  it("should exit with error when no --token-ids and no metadata-results.json", async () => {
    const { cmd } = await setup();

    await expect(
      runCommand(cmd, "--to", "0xRecipient")
    ).rejects.toThrow("process.exit");

    expect(mockExit).toHaveBeenCalledWith(1);
  });

  it("should save mint-result.json after successful mint", async () => {
    const { cmd, mockMintBatchTokens } = await setup();
    mockMintBatchTokens.mockResolvedValue({
      txHash: "0xsavedtx",
      tokenIds: [BigInt("123456"), BigInt("654321"), BigInt("789012"), BigInt("210987")],
    });
    writeMetadataResults(multipleEntries());

    await runCommand(cmd, "--to", "0xRecipient");

    const resultPath = path.join(tmpDir, "output", "mint-result.json");
    expect(fs.existsSync(resultPath)).toBe(true);
    const saved = JSON.parse(fs.readFileSync(resultPath, "utf-8"));
    expect(saved).toMatchObject({
      txHash: "0xsavedtx",
      mintedTo: "0xRecipient",
      tokenCount: 4,
      amount: 1,
      tokenIds: [
        ethers.toBeHex(123456n, 32),
        ethers.toBeHex(BigInt("654321"), 32),
        ethers.toBeHex(789012n, 32),
        ethers.toBeHex(BigInt("210987"), 32),
      ],
    });
  });

  it("should log the transaction hash on success", async () => {
    const { cmd, mockMintBatchTokens } = await setup();
    mockMintBatchTokens.mockResolvedValue({
      txHash: "0xtxhash999",
      tokenIds: [BigInt("123456"), BigInt("654321")],
    });
    writeMetadataResults(singleEntry());

    await runCommand(cmd, "--to", "0xRecipient");

    const logs = (console.log as ReturnType<typeof vi.fn>).mock.calls.map(
      (c) => c[0]
    );
    expect(logs).toContainEqual(expect.stringContaining("0xtxhash999"));
  });
});
