import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import fs from "fs";
import path from "path";
import os from "os";

// Tiny valid 1x1 PNG buffer
const TINY_PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAAC0lEQVQI12NgAAIABQAB" +
    "Nl7BcQAAAABJRU5ErkJggg==",
  "base64"
);

// --- Hoisted mocks (available before vi.mock factories run) ---

const {
  mockGroup,
  mockFileUpload,
  mockGroupCreate,
  mockGroupAddFiles,
  mockCid,
  mockFilesList,
  mockFetch,
} = vi.hoisted(() => ({
  mockGroup: vi.fn(),
  mockFileUpload: vi.fn(),
  mockGroupCreate: vi.fn(),
  mockGroupAddFiles: vi.fn(),
  mockCid: vi.fn(),
  mockFilesList: vi.fn(),
  mockFetch: vi.fn(),
}));

// Use a class so `new PinataSDK()` works even after mockReset clears vi.fn implementations
vi.mock("pinata", () => ({
  PinataSDK: class {
    upload = { file: mockFileUpload };
    groups = { create: mockGroupCreate, addFiles: mockGroupAddFiles };
    files = { list: mockFilesList };
  },
}));

vi.mock("../config", () => ({
  config: {
    pinataJwt: "test-jwt-token",
    pinataGateway: "test-gateway",
  },
}));

vi.stubGlobal("fetch", mockFetch);

// Static imports — resolved against the mocked modules above
import {
  uploadMetadataFolder,
  uploadImagesGrouped,
} from "./pinataService";

// --- Helpers ---

function createDirStructure(
  base: string,
  structure: Record<
    string,
    Record<string, string[] | Record<string, string[]>>
  >
) {
  for (const [parent, categories] of Object.entries(structure)) {
    for (const [category, contents] of Object.entries(categories)) {
      const categoryPath = path.join(base, parent, category);
      if (Array.isArray(contents)) {
        fs.mkdirSync(categoryPath, { recursive: true });
        for (const file of contents) {
          fs.writeFileSync(path.join(categoryPath, file), TINY_PNG);
        }
      } else {
        for (const [subDir, files] of Object.entries(contents)) {
          const subPath = path.join(categoryPath, subDir);
          fs.mkdirSync(subPath, { recursive: true });
          for (const file of files) {
            fs.writeFileSync(path.join(subPath, file), TINY_PNG);
          }
        }
      }
    }
  }
}

function setupFetchResponse(ipfsHash: string) {
  mockFetch.mockResolvedValueOnce({
    ok: true,
    json: async () => ({ IpfsHash: ipfsHash }),
  });
}

// --- Tests ---

describe("pinataService", () => {
  let tmpDir: string;

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "pinata-svc-test-"));
    vi.spyOn(console, "log").mockImplementation(() => {});
    vi.spyOn(console, "warn").mockImplementation(() => {});

    // Re-configure mock defaults after automatic mockReset
    mockFileUpload.mockReturnValue({ group: mockGroup });
    mockGroup.mockResolvedValue({
      id: "file-id-1",
      cid: "QmFile1",
      name: "test.png",
    });
    mockGroupCreate.mockResolvedValue({ id: "grp-id-1", name: "test_group" });
    mockGroupAddFiles.mockResolvedValue([{ id: "file-id", status: "ok" }]);
    mockFilesList.mockReturnValue({ cid: mockCid });
    mockCid.mockResolvedValue({ files: [{ id: "looked-up-id" }] });
  });

  afterEach(() => {
    fs.rmSync(tmpDir, { recursive: true, force: true });
    vi.restoreAllMocks();
  });

  // =========================================================================
  // uploadMetadataFolder
  // =========================================================================
  describe("uploadMetadataFolder", () => {
    it("should upload JSON files via REST API and return CID with /metadata suffix", async () => {
      const dir = path.join(tmpDir, "meta");
      fs.mkdirSync(dir);
      fs.writeFileSync(path.join(dir, "1.json"), '{"name":"token1"}');
      fs.writeFileSync(path.join(dir, "2.json"), '{"name":"token2"}');
      fs.writeFileSync(path.join(dir, "notes.txt"), "skip");

      setupFetchResponse("QmMetaHash");

      const result = await uploadMetadataFolder(dir);

      expect(result).toBe("QmMetaHash/metadata");

      expect(mockFetch).toHaveBeenCalledTimes(1);
      const [url, opts] = mockFetch.mock.calls[0];
      expect(url).toBe("https://api.pinata.cloud/pinning/pinFileToIPFS");
      expect(opts.method).toBe("POST");
      expect(opts.headers.Authorization).toBe("Bearer test-jwt-token");
      expect(opts.body).toBeInstanceOf(FormData);
    });

    it("should throw when no JSON files are found", async () => {
      const dir = path.join(tmpDir, "nojson");
      fs.mkdirSync(dir);
      fs.writeFileSync(path.join(dir, "image.png"), TINY_PNG);

      await expect(uploadMetadataFolder(dir)).rejects.toThrow(
        "No JSON files found"
      );
    });

    it("should throw on HTTP error response", async () => {
      const dir = path.join(tmpDir, "meta-err");
      fs.mkdirSync(dir);
      fs.writeFileSync(path.join(dir, "1.json"), "{}");

      mockFetch.mockResolvedValueOnce({
        ok: false,
        status: 500,
        text: async () => "Internal Server Error",
      });

      await expect(uploadMetadataFolder(dir)).rejects.toThrow(
        "Pinata folder upload failed: 500"
      );
    });
  });

  // =========================================================================
  // uploadImagesGrouped
  // =========================================================================
  describe("uploadImagesGrouped", () => {
    it("should throw when no parent folders exist", async () => {
      const dir = path.join(tmpDir, "nope");
      fs.mkdirSync(dir);
      fs.writeFileSync(path.join(dir, "stray.png"), TINY_PNG);

      await expect(uploadImagesGrouped(dir)).rejects.toThrow(
        "No parent folders found"
      );
    });

    it("should skip empty categories with a warning", async () => {
      createDirStructure(tmpDir, {
        avatar: {
          empty: [],
          bodyAcc: ["flag.png"],
        },
      });

      mockGroupCreate.mockResolvedValue({
        id: "grp-body",
        name: "avatar_bodyAcc",
      });
      mockGroup.mockResolvedValue({
        id: "f-1",
        cid: "QmFlag",
        name: "flag.png",
      });

      const results = await uploadImagesGrouped(tmpDir);

      expect(results.totalGroups).toBe(1);
      expect(results.groups[0].groupName).toBe("avatar_bodyAcc");

      const warns = (
        console.warn as ReturnType<typeof vi.fn>
      ).mock.calls.map((c) => c.join(" "));
      expect(
        warns.some((w) => w.includes("[SKIP]") && w.includes("avatar_empty"))
      ).toBe(true);
    });

    it("should handle flat categories (image files directly in category)", async () => {
      createDirStructure(tmpDir, {
        avatar: {
          bodyAcc: ["flag.png", "shield.png"],
        },
      });

      mockGroupCreate.mockResolvedValue({
        id: "grp-body",
        name: "avatar_bodyAcc",
      });
      mockGroup
        .mockResolvedValueOnce({ id: "f-1", cid: "QmFlag", name: "flag.png" })
        .mockResolvedValueOnce({
          id: "f-2",
          cid: "QmShield",
          name: "shield.png",
        });

      const results = await uploadImagesGrouped(tmpDir);

      expect(results.totalGroups).toBe(1);
      expect(results.totalItems).toBe(2);

      const group = results.groups[0];
      expect(group.groupName).toBe("avatar_bodyAcc");
      expect(group.groupId).toBe("grp-body");
      expect(group.parentFolder).toBe("avatar");
      expect(group.category).toBe("bodyAcc");

      expect(mockGroupCreate).toHaveBeenCalledWith({ name: "avatar_bodyAcc" });
      expect(mockFileUpload).toHaveBeenCalledTimes(2);
      expect(mockGroup).toHaveBeenCalledTimes(2);

      expect(group.items).toEqual([
        {
          name: "flag.png",
          type: "file",
          cid: "QmFlag",
          ipfsUrl: "ipfs://QmFlag",
          fileId: "f-1",
        },
        {
          name: "shield.png",
          type: "file",
          cid: "QmShield",
          ipfsUrl: "ipfs://QmShield",
          fileId: "f-2",
        },
      ]);
    });

    it("should handle nested categories (sub-subfolders uploaded as directories)", async () => {
      createDirStructure(tmpDir, {
        avatar: {
          face: {
            face1: ["eyes.png", "mouth.png"],
            face2: ["eyes.png"],
          },
        },
      });

      mockGroupCreate.mockResolvedValue({
        id: "grp-face",
        name: "avatar_face",
      });

      setupFetchResponse("QmFace1Hash");
      setupFetchResponse("QmFace2Hash");

      mockCid
        .mockResolvedValueOnce({ files: [{ id: "lid-1" }] })
        .mockResolvedValueOnce({ files: [{ id: "lid-2" }] });

      const results = await uploadImagesGrouped(tmpDir);

      expect(results.totalGroups).toBe(1);
      expect(results.totalItems).toBe(2);
      expect(results.groups[0].groupName).toBe("avatar_face");

      // Verify REST API folder uploads
      expect(mockFetch).toHaveBeenCalledTimes(2);
      for (const call of mockFetch.mock.calls) {
        expect(call[0]).toBe(
          "https://api.pinata.cloud/pinning/pinFileToIPFS"
        );
        expect(call[1].headers.Authorization).toBe("Bearer test-jwt-token");
      }

      // Verify file ID lookups strip folder path from CID
      expect(mockFilesList).toHaveBeenCalledTimes(2);
      expect(mockCid).toHaveBeenCalledWith("QmFace1Hash");
      expect(mockCid).toHaveBeenCalledWith("QmFace2Hash");

      // Verify group association
      expect(mockGroupAddFiles).toHaveBeenCalledTimes(2);
      expect(mockGroupAddFiles).toHaveBeenCalledWith({
        groupId: "grp-face",
        files: ["lid-1"],
      });
      expect(mockGroupAddFiles).toHaveBeenCalledWith({
        groupId: "grp-face",
        files: ["lid-2"],
      });

      expect(results.groups[0].items).toEqual([
        {
          name: "face1",
          type: "folder",
          cid: "QmFace1Hash/face1",
          ipfsUrl: "ipfs://QmFace1Hash/face1",
          fileId: "lid-1",
        },
        {
          name: "face2",
          type: "folder",
          cid: "QmFace2Hash/face2",
          ipfsUrl: "ipfs://QmFace2Hash/face2",
          fileId: "lid-2",
        },
      ]);
    });

    it("should handle mixed categories (both files and subdirs)", async () => {
      const catPath = path.join(tmpDir, "avatar", "mixed");
      fs.mkdirSync(catPath, { recursive: true });
      fs.writeFileSync(path.join(catPath, "logo.png"), TINY_PNG);
      const subPath = path.join(catPath, "variant1");
      fs.mkdirSync(subPath);
      fs.writeFileSync(path.join(subPath, "alt.png"), TINY_PNG);

      mockGroupCreate.mockResolvedValue({
        id: "grp-mix",
        name: "avatar_mixed",
      });
      mockGroup.mockResolvedValueOnce({
        id: "f-logo",
        cid: "QmLogo",
        name: "logo.png",
      });
      setupFetchResponse("QmVar1Hash");
      mockCid.mockResolvedValueOnce({ files: [{ id: "lid-v1" }] });

      const results = await uploadImagesGrouped(tmpDir);

      expect(results.totalItems).toBe(2);
      const group = results.groups[0];

      expect(group.items[0]).toEqual({
        name: "logo.png",
        type: "file",
        cid: "QmLogo",
        ipfsUrl: "ipfs://QmLogo",
        fileId: "f-logo",
      });
      expect(group.items[1]).toEqual({
        name: "variant1",
        type: "folder",
        cid: "QmVar1Hash/variant1",
        ipfsUrl: "ipfs://QmVar1Hash/variant1",
        fileId: "lid-v1",
      });
    });

    it("should handle multiple parent folders with multiple categories", async () => {
      createDirStructure(tmpDir, {
        avatar: { bodyAcc: ["flag.png"] },
        thumbnail: { skin: ["default.png"] },
      });

      mockGroupCreate
        .mockResolvedValueOnce({ id: "grp-1", name: "avatar_bodyAcc" })
        .mockResolvedValueOnce({ id: "grp-2", name: "thumbnail_skin" });
      mockGroup
        .mockResolvedValueOnce({ id: "f-1", cid: "QmFlag", name: "flag.png" })
        .mockResolvedValueOnce({
          id: "f-2",
          cid: "QmDefault",
          name: "default.png",
        });

      const results = await uploadImagesGrouped(tmpDir);

      expect(results.totalGroups).toBe(2);
      expect(results.totalItems).toBe(2);
      expect(results.groups[0].groupName).toBe("avatar_bodyAcc");
      expect(results.groups[0].parentFolder).toBe("avatar");
      expect(results.groups[1].groupName).toBe("thumbnail_skin");
      expect(results.groups[1].parentFolder).toBe("thumbnail");
    });

    it("should throw when nested subfolder has no image files", async () => {
      const subPath = path.join(tmpDir, "avatar", "face", "empty_face");
      fs.mkdirSync(subPath, { recursive: true });
      fs.writeFileSync(path.join(subPath, "readme.txt"), "no images");

      mockGroupCreate.mockResolvedValue({
        id: "grp-face",
        name: "avatar_face",
      });

      await expect(uploadImagesGrouped(tmpDir)).rejects.toThrow(
        "No image files found in folder"
      );
    });

    it("should return correct result shape", async () => {
      createDirStructure(tmpDir, {
        avatar: { bodyAcc: ["item.png"] },
      });

      mockGroupCreate.mockResolvedValue({
        id: "grp-1",
        name: "avatar_bodyAcc",
      });
      mockGroup.mockResolvedValueOnce({
        id: "f-1",
        cid: "QmItem",
        name: "item.png",
      });

      const results = await uploadImagesGrouped(tmpDir);

      expect(results).toHaveProperty("groups");
      expect(results).toHaveProperty("totalItems");
      expect(results).toHaveProperty("totalGroups");
      expect(Array.isArray(results.groups)).toBe(true);

      const g = results.groups[0];
      expect(g).toHaveProperty("groupName");
      expect(g).toHaveProperty("groupId");
      expect(g).toHaveProperty("parentFolder");
      expect(g).toHaveProperty("category");
      expect(g).toHaveProperty("items");

      const item = g.items[0];
      expect(item).toHaveProperty("name");
      expect(item).toHaveProperty("type");
      expect(item).toHaveProperty("cid");
      expect(item).toHaveProperty("ipfsUrl");
      expect(item).toHaveProperty("fileId");
    });

    it("should support all image extensions", async () => {
      const exts = ["png", "jpg", "jpeg", "gif", "svg", "webp"];
      const catPath = path.join(tmpDir, "parent", "allexts");
      fs.mkdirSync(catPath, { recursive: true });
      for (const ext of exts) {
        fs.writeFileSync(path.join(catPath, `img.${ext}`), TINY_PNG);
      }

      mockGroupCreate.mockResolvedValue({
        id: "grp-ext",
        name: "parent_allexts",
      });
      for (let i = 0; i < exts.length; i++) {
        mockGroup.mockResolvedValueOnce({
          id: `f-${i}`,
          cid: `QmExt${i}`,
          name: `img.${exts[i]}`,
        });
      }

      const results = await uploadImagesGrouped(tmpDir);

      expect(results.totalItems).toBe(exts.length);
      expect(mockFileUpload).toHaveBeenCalledTimes(exts.length);
    });
  });
});
