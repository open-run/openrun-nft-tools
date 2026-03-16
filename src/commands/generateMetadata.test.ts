import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import fs from "fs";
import path from "path";
import os from "os";
import { Command } from "commander";
import type { GroupedUploadResults, GroupMetadataResult } from "../types";

vi.mock("../services/metadataService", () => ({
  generateMetadataFromGrouped: vi.fn(),
}));

vi.mock("../config", () => ({
  config: {
    imagesDir: "./images",
  },
}));

describe("generate-metadata command", () => {
  let tmpDir: string;
  const originalCwd = process.cwd();
  let mockExit: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    vi.resetModules();
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "gen-meta-test-"));
    process.chdir(tmpDir);
    // Pre-create output dir since the mocked generateMetadata won't do it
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
    const metaSvc = await import("../services/metadataService");
    const mod = await import("./generateMetadata");
    return {
      cmd: mod.generateMetadataCommand,
      mockGenerateMetadataFromGrouped: vi.mocked(
        metaSvc.generateMetadataFromGrouped
      ),
    };
  }

  async function runCommand(cmd: Command, ...args: string[]) {
    const parent = new Command();
    parent.addCommand(cmd);
    return parent.parseAsync(["node", "test", "generate-metadata", ...args]);
  }

  function createGroupedUploadResults(): GroupedUploadResults {
    return {
      groups: [
        {
          groupName: "avatar_face",
          groupId: "grp-face",
          parentFolder: "avatar",
          category: "face",
          items: [
            {
              name: "face1",
              type: "folder",
              cid: "QmFace1/face1",
              ipfsUrl: "ipfs://QmFace1/face1",
              fileId: "f-1",
            },
            {
              name: "eyes.png",
              type: "file",
              cid: "QmEyes",
              ipfsUrl: "ipfs://QmEyes",
              fileId: "f-2",
            },
          ],
        },
      ],
      totalItems: 2,
      totalGroups: 1,
    };
  }

  function writeInputFile(data: GroupedUploadResults): string {
    const inputPath = path.join(tmpDir, "grouped-upload-results.json");
    fs.writeFileSync(inputPath, JSON.stringify(data));
    return inputPath;
  }

  it("should exit with error when input file is missing", async () => {
    const { cmd } = await setup();
    await expect(
      runCommand(cmd, "--input", "/nonexistent/grouped-upload-results.json")
    ).rejects.toThrow("process.exit");
    expect(mockExit).toHaveBeenCalledWith(1);
  });

  it("should exit with error when grouped input JSON shape is invalid", async () => {
    const { cmd } = await setup();
    const invalidPath = path.join(tmpDir, "invalid-grouped.json");
    fs.writeFileSync(invalidPath, JSON.stringify({ groups: "not-an-array" }));

    await expect(runCommand(cmd, "--input", invalidPath)).rejects.toThrow(
      "process.exit"
    );
    expect(mockExit).toHaveBeenCalledWith(1);
  });

  it("should generate grouped metadata from grouped upload results", async () => {
    const { cmd, mockGenerateMetadataFromGrouped } = await setup();
    const groupedResults = createGroupedUploadResults();
    const inputPath = writeInputFile(groupedResults);

    const metadataResults: GroupMetadataResult[] = [
      {
        name: "face1",
        nameHash: "hash-face1",
        fileName: "hash-face1.json",
        filePath: "/tmp/hash-face1.json",
        imageCID: "QmFace1/face1",
        category: "face",
        parentFolder: "avatar",
      },
    ];
    mockGenerateMetadataFromGrouped.mockReturnValue(metadataResults);

    await runCommand(cmd, "--input", inputPath);

    expect(mockGenerateMetadataFromGrouped).toHaveBeenCalledWith(
      groupedResults,
      "./output/metadata",
      "./images"
    );
  });

  it("should save metadata results JSON", async () => {
    const { cmd, mockGenerateMetadataFromGrouped } = await setup();
    const inputPath = writeInputFile(createGroupedUploadResults());

    const metadataResults: GroupMetadataResult[] = [
      {
        name: "eyes",
        nameHash: "hash-eyes",
        fileName: "hash-eyes.json",
        filePath: "/tmp/hash-eyes.json",
        imageCID: "QmEyes",
        category: "face",
        parentFolder: "avatar",
      },
    ];
    mockGenerateMetadataFromGrouped.mockReturnValue(metadataResults);

    await runCommand(cmd, "--input", inputPath);

    const resultsPath = path.join(tmpDir, "output", "metadata-results.json");
    expect(fs.existsSync(resultsPath)).toBe(true);
    const saved = JSON.parse(fs.readFileSync(resultsPath, "utf-8"));
    expect(saved).toEqual(metadataResults);
  });

  it("should print generation summary based on grouped input", async () => {
    const { cmd, mockGenerateMetadataFromGrouped } = await setup();
    const inputPath = writeInputFile(createGroupedUploadResults());
    mockGenerateMetadataFromGrouped.mockReturnValue([]);

    await runCommand(cmd, "--input", inputPath);

    const logs = (console.log as ReturnType<typeof vi.fn>).mock.calls.map(
      (c) => c[0]
    );
    expect(logs).toContainEqual(
      expect.stringContaining("Generating metadata for 2 items across 1 groups")
    );
    expect(logs).toContainEqual(
      expect.stringContaining("Saved metadata results to output/metadata-results.json")
    );
  });
});
