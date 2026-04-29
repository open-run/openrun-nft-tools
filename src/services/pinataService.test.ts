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

// --- Hoisted mocks ---

const {
  mockPublicFile,
  mockPublicFileArray,
  mockPublicGroupCreate,
  mockPublicGroupList,
  mockPublicFilesList,
} = vi.hoisted(() => {
  return {
    mockPublicFile: vi.fn(),
    mockPublicFileArray: vi.fn(),
    mockPublicGroupCreate: vi.fn(),
    mockPublicGroupList: vi.fn(),
    mockPublicFilesList: vi.fn(),
  };
});

vi.mock("pinata", () => ({
  PinataSDK: class {
    upload = {
      public: {
        file: mockPublicFile,
        fileArray: mockPublicFileArray,
      },
    };
    groups = {
      public: {
        create: mockPublicGroupCreate,
        list: mockPublicGroupList,
      },
    };
    files = {
      public: {
        list: mockPublicFilesList,
      },
    };
  },
}));

vi.mock("../config", () => ({
  config: {
    pinataImagesJwt: "test-images-jwt",
    pinataImagesGateway: "test-images-gateway",
    pinataMetadataJwt: "test-metadata-jwt",
    pinataMetadataGateway: "test-metadata-gateway",
  },
}));

// Static imports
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

/** Set up a mock upload chain that resolves to { id, cid } */
function setupUploadChain(
  mockFn: ReturnType<typeof vi.fn>,
  id: string,
  cid: string
) {
  const result = { id, cid };
  const chain: any = {
    group: vi.fn().mockReturnThis(),
    name: vi.fn().mockReturnThis(),
    then: (fn: any) => Promise.resolve(result).then(fn),
  };
  chain.group.mockReturnValue(chain);
  chain.name.mockReturnValue(chain);
  mockFn.mockReturnValueOnce(chain);
  return chain;
}

/** Set up groups.public.list() → .name() chain returning no matches */
function setupGroupListEmpty() {
  const chain: any = {
    name: vi.fn(),
    then: (fn: any) => Promise.resolve({ groups: [] }).then(fn),
  };
  chain.name.mockReturnValue(chain);
  mockPublicGroupList.mockReturnValue(chain);
}

/** Set up files.public.list() → .group() chain returning no files */
function setupFilesListEmpty() {
  const chain: any = {
    group: vi.fn(),
    then: (fn: any) => Promise.resolve({ files: [] }).then(fn),
  };
  chain.group.mockReturnValue(chain);
  mockPublicFilesList.mockReturnValue(chain);
}

// --- Tests ---

describe("pinataService", () => {
  let tmpDir: string;

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "pinata-svc-test-"));
    vi.spyOn(console, "log").mockImplementation(() => {});
    vi.spyOn(console, "warn").mockImplementation(() => {});

    // Default: no existing groups or files (fresh upload)
    setupGroupListEmpty();
    setupFilesListEmpty();
  });

  afterEach(() => {
    fs.rmSync(tmpDir, { recursive: true, force: true });
    vi.restoreAllMocks();
    mockPublicFile.mockReset();
    mockPublicFileArray.mockReset();
    mockPublicGroupCreate.mockReset();
    mockPublicGroupList.mockReset();
    mockPublicFilesList.mockReset();
  });

  // =========================================================================
  // uploadMetadataFolder
  // =========================================================================
  describe("uploadMetadataFolder", () => {
    it("should upload JSON files via SDK fileArray and return CID", async () => {
      const dir = path.join(tmpDir, "meta");
      fs.mkdirSync(dir);
      fs.writeFileSync(path.join(dir, "1.json"), '{"name":"token1"}');
      fs.writeFileSync(path.join(dir, "2.json"), '{"name":"token2"}');
      fs.writeFileSync(path.join(dir, "notes.txt"), "skip");

      setupUploadChain(mockPublicFileArray, "meta-id", "QmMetaHash");

      const result = await uploadMetadataFolder(dir);

      expect(result).toBe("QmMetaHash");
      expect(mockPublicFileArray).toHaveBeenCalledTimes(1);

      // Verify only JSON files were included
      const files = mockPublicFileArray.mock.calls[0][0] as File[];
      expect(files).toHaveLength(2);
      expect(files.map((f) => f.name).sort()).toEqual(["1.json", "2.json"]);
    });

    it("should throw when no JSON files are found", async () => {
      const dir = path.join(tmpDir, "nojson");
      fs.mkdirSync(dir);
      fs.writeFileSync(path.join(dir, "image.png"), TINY_PNG);

      await expect(uploadMetadataFolder(dir)).rejects.toThrow(
        "No JSON files found"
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

      mockPublicGroupCreate.mockResolvedValue({
        id: "grp-body",
        name: "avatar_bodyAcc",
      });
      setupUploadChain(mockPublicFile, "f-1", "QmFlag");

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

      mockPublicGroupCreate.mockResolvedValue({
        id: "grp-body",
        name: "avatar_bodyAcc",
      });
      setupUploadChain(mockPublicFile, "f-1", "QmFlag");
      setupUploadChain(mockPublicFile, "f-2", "QmShield");

      const results = await uploadImagesGrouped(tmpDir);

      expect(results.totalGroups).toBe(1);
      expect(results.totalItems).toBe(2);

      const group = results.groups[0];
      expect(group.groupName).toBe("avatar_bodyAcc");
      expect(group.groupId).toBe("grp-body");
      expect(group.parentFolder).toBe("avatar");
      expect(group.category).toBe("bodyAcc");

      expect(mockPublicGroupCreate).toHaveBeenCalledWith({
        name: "avatar_bodyAcc",
      });
      expect(mockPublicFile).toHaveBeenCalledTimes(2);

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

      mockPublicGroupCreate.mockResolvedValue({
        id: "grp-face",
        name: "avatar_face",
      });
      setupUploadChain(mockPublicFileArray, "dir-1", "QmFace1Hash");
      setupUploadChain(mockPublicFileArray, "dir-2", "QmFace2Hash");

      const results = await uploadImagesGrouped(tmpDir);

      expect(results.totalGroups).toBe(1);
      expect(results.totalItems).toBe(2);
      expect(results.groups[0].groupName).toBe("avatar_face");

      // Verify fileArray was called with image files
      expect(mockPublicFileArray).toHaveBeenCalledTimes(2);
      const face1Files = mockPublicFileArray.mock.calls[0][0] as File[];
      expect(face1Files).toHaveLength(2);
      expect(face1Files.map((f) => f.name).sort()).toEqual([
        "eyes.png",
        "mouth.png",
      ]);

      expect(results.groups[0].items).toEqual([
        {
          name: "face1",
          type: "folder",
          cid: "QmFace1Hash",
          ipfsUrl: "ipfs://QmFace1Hash",
          fileId: "dir-1",
          children: ["eyes.png", "mouth.png"],
        },
        {
          name: "face2",
          type: "folder",
          cid: "QmFace2Hash",
          ipfsUrl: "ipfs://QmFace2Hash",
          fileId: "dir-2",
          children: ["eyes.png"],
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

      mockPublicGroupCreate.mockResolvedValue({
        id: "grp-mix",
        name: "avatar_mixed",
      });
      setupUploadChain(mockPublicFile, "f-logo", "QmLogo");
      setupUploadChain(mockPublicFileArray, "dir-v1", "QmVar1Hash");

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
        cid: "QmVar1Hash",
        ipfsUrl: "ipfs://QmVar1Hash",
        fileId: "dir-v1",
        children: ["alt.png"],
      });
    });

    it("should handle multiple parent folders with multiple categories", async () => {
      createDirStructure(tmpDir, {
        avatar: { bodyAcc: ["flag.png"] },
        thumbnail: { skin: ["default.png"] },
      });

      mockPublicGroupCreate
        .mockResolvedValueOnce({ id: "grp-1", name: "avatar_bodyAcc" })
        .mockResolvedValueOnce({ id: "grp-2", name: "thumbnail_skin" });
      setupUploadChain(mockPublicFile, "f-1", "QmFlag");
      setupUploadChain(mockPublicFile, "f-2", "QmDefault");

      const results = await uploadImagesGrouped(tmpDir);

      expect(results.totalGroups).toBe(2);
      expect(results.totalItems).toBe(2);
      expect(results.groups[0].groupName).toBe("avatar_bodyAcc");
      expect(results.groups[0].parentFolder).toBe("avatar");
      expect(results.groups[1].groupName).toBe("thumbnail_skin");
      expect(results.groups[1].parentFolder).toBe("thumbnail");
    });

    it("should skip nested subfolder with no image files", async () => {
      const subPath = path.join(tmpDir, "avatar", "face", "empty_face");
      fs.mkdirSync(subPath, { recursive: true });
      fs.writeFileSync(path.join(subPath, "readme.txt"), "no images");

      mockPublicGroupCreate.mockResolvedValue({
        id: "grp-face",
        name: "avatar_face",
      });

      const results = await uploadImagesGrouped(tmpDir);

      expect(results.totalItems).toBe(0);
      const warns = (
        console.warn as ReturnType<typeof vi.fn>
      ).mock.calls.map((c) => c.join(" "));
      expect(
        warns.some((w) => w.includes("[SKIP]") && w.includes("empty_face"))
      ).toBe(true);
    });

    it("should return correct result shape", async () => {
      createDirStructure(tmpDir, {
        avatar: { bodyAcc: ["item.png"] },
      });

      mockPublicGroupCreate.mockResolvedValue({
        id: "grp-1",
        name: "avatar_bodyAcc",
      });
      setupUploadChain(mockPublicFile, "f-1", "QmItem");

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

      mockPublicGroupCreate.mockResolvedValue({
        id: "grp-ext",
        name: "parent_allexts",
      });
      for (let i = 0; i < exts.length; i++) {
        setupUploadChain(mockPublicFile, `f-${i}`, `QmExt${i}`);
      }

      const results = await uploadImagesGrouped(tmpDir);

      expect(results.totalItems).toBe(exts.length);
      expect(mockPublicFile).toHaveBeenCalledTimes(exts.length);
    });
  });
});
