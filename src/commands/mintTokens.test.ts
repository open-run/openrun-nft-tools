import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import fs from "fs";
import path from "path";
import os from "os";
import { Command } from "commander";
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
        nameHash: "abc123",
        fileName: "abc123.json",
        filePath: "/tmp/abc123.json",
        imageCID: "QmImg1",
        category: "bodyAcc",
        parentFolder: "avatar",
      },
    ];
  }

  function multipleEntries(): GroupMetadataResult[] {
    return [
      {
        name: "shoes1",
        nameHash: "abc123",
        fileName: "abc123.json",
        filePath: "/tmp/abc123.json",
        imageCID: "QmImg1",
        category: "bodyAcc",
        parentFolder: "avatar",
      },
      {
        name: "hat1",
        nameHash: "def456",
        fileName: "def456.json",
        filePath: "/tmp/def456.json",
        imageCID: "QmImg2",
        category: "headAcc",
        parentFolder: "avatar",
      },
    ];
  }

  it("should mint single token from metadata-results.json when it has 1 entry", async () => {
    const { cmd, mockMintToken, mockMintBatchTokens } = await setup();
    mockMintToken.mockResolvedValue("0xsingle");
    writeMetadataResults(singleEntry());

    await runCommand(cmd, "--to", "0xRecipient");

    expect(mockMintToken).toHaveBeenCalledWith(
      "0xRecipient",
      BigInt("0xabc123"),
      1
    );
    expect(mockMintBatchTokens).not.toHaveBeenCalled();
  });

  it("should batch mint from metadata-results.json when it has multiple entries", async () => {
    const { cmd, mockMintToken, mockMintBatchTokens } = await setup();
    mockMintBatchTokens.mockResolvedValue("0xbatch");
    writeMetadataResults(multipleEntries());

    await runCommand(cmd, "--to", "0xRecipient");

    expect(mockMintBatchTokens).toHaveBeenCalledWith(
      "0xRecipient",
      [BigInt("0xabc123"), BigInt("0xdef456")],
      [1, 1]
    );
    expect(mockMintToken).not.toHaveBeenCalled();
  });

  it("should accept --token-ids with hex values instead of reading metadata", async () => {
    const { cmd, mockMintBatchTokens } = await setup();
    mockMintBatchTokens.mockResolvedValue("0xhextx");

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
    mockMintBatchTokens.mockResolvedValue("0xbatch");
    writeMetadataResults(multipleEntries());

    await runCommand(cmd, "--to", "0xRecipient", "--amount", "5");

    expect(mockMintBatchTokens).toHaveBeenCalledWith(
      "0xRecipient",
      [BigInt("0xabc123"), BigInt("0xdef456")],
      [5, 5]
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
    mockMintBatchTokens.mockResolvedValue("0xsavedtx");
    writeMetadataResults(multipleEntries());

    await runCommand(cmd, "--to", "0xRecipient");

    const resultPath = path.join(tmpDir, "output", "mint-result.json");
    expect(fs.existsSync(resultPath)).toBe(true);
    const saved = JSON.parse(fs.readFileSync(resultPath, "utf-8"));
    expect(saved).toMatchObject({
      txHash: "0xsavedtx",
      mintedTo: "0xRecipient",
      tokenCount: 2,
      amount: 1,
      tokenIds: ["0xabc123", "0xdef456"],
    });
  });

  it("should log the transaction hash on success", async () => {
    const { cmd, mockMintToken } = await setup();
    mockMintToken.mockResolvedValue("0xtxhash999");
    writeMetadataResults(singleEntry());

    await runCommand(cmd, "--to", "0xRecipient");

    const logs = (console.log as ReturnType<typeof vi.fn>).mock.calls.map(
      (c) => c[0]
    );
    expect(logs).toContainEqual(expect.stringContaining("0xtxhash999"));
  });
});
