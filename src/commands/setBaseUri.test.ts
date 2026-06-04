import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import fs from "fs";
import path from "path";
import os from "os";
import { Command } from "commander";

vi.mock("../services/contractService", () => ({
  setBaseURI: vi.fn(),
}));

vi.mock("../config", () => ({
  config: {
    swarmGatewayUrl: "https://gw.test",
  },
}));

describe("set-base-uri command", () => {
  let tmpDir: string;
  const originalCwd = process.cwd();
  let mockExit: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    vi.resetModules();
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "set-base-uri-test-"));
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

  async function setup() {
    const contractSvc = await import("../services/contractService");
    const mod = await import("./setBaseUri");
    const mock = vi.mocked(contractSvc.setBaseURI);
    return { cmd: mod.setBaseUriCommand, mockSetBaseURI: mock };
  }

  async function runCommand(cmd: Command, ...args: string[]) {
    const parent = new Command();
    parent.addCommand(cmd);
    return parent.parseAsync(["node", "test", "set-base-uri", ...args]);
  }

  it("should build a gateway baseURI from the --ref option", async () => {
    const { cmd, mockSetBaseURI } = await setup();
    mockSetBaseURI.mockResolvedValue("0xtxhash123");

    await runCommand(cmd, "--ref", "RefTest");

    expect(mockSetBaseURI).toHaveBeenCalledWith(
      "https://gw.test/bzz/RefTest/"
    );
  });

  it("should use reference from output/metadata-ref.txt when --ref is not provided", async () => {
    const { cmd, mockSetBaseURI } = await setup();
    fs.mkdirSync(path.join(tmpDir, "output"), { recursive: true });
    fs.writeFileSync(
      path.join(tmpDir, "output", "metadata-ref.txt"),
      "RefFromFile\n"
    );
    mockSetBaseURI.mockResolvedValue("0xtxhash456");

    await runCommand(cmd);

    expect(mockSetBaseURI).toHaveBeenCalledWith(
      "https://gw.test/bzz/RefFromFile/"
    );
  });

  it("should exit with error when no reference and no metadata-ref.txt file", async () => {
    const { cmd } = await setup();

    await expect(runCommand(cmd)).rejects.toThrow("process.exit");
    expect(mockExit).toHaveBeenCalledWith(1);
  });

  it("should log the transaction hash on success", async () => {
    const { cmd, mockSetBaseURI } = await setup();
    mockSetBaseURI.mockResolvedValue("0xabc123");

    await runCommand(cmd, "--ref", "RefTest");

    const logs = (console.log as ReturnType<typeof vi.fn>).mock.calls.map(
      (c) => c[0]
    );
    expect(logs).toContainEqual(expect.stringContaining("0xabc123"));
  });
});
