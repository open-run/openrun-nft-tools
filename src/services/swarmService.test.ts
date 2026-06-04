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

const { mockUploadFile, mockUploadFiles } = vi.hoisted(() => {
  return {
    mockUploadFile: vi.fn(),
    mockUploadFiles: vi.fn(),
  };
});

vi.mock("@ethersphere/bee-js", () => ({
  Bee: class {
    uploadFile = mockUploadFile;
    uploadFiles = mockUploadFiles;
  },
}));

vi.mock("../config", () => ({
  config: {
    swarmBeeApiUrl: "http://test:1633",
    swarmStampBatchId: "deadbeef",
    swarmGatewayUrl: "https://gw.test",
  },
}));

// Static imports (after mocks)
import { uploadMetadataFolder, uploadImagesGrouped } from "./swarmService";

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

/** An UploadResult-shaped object whose reference resolves to the given hex. */
function fakeResult(hex: string) {
  return { reference: { toHex: () => hex, toString: () => hex } };
}

/** Queue a single-file upload to return the given reference. */
function nextFile(hex: string) {
  mockUploadFile.mockResolvedValueOnce(fakeResult(hex));
}

/** Queue a collection upload to return the given reference. */
function nextFiles(hex: string) {
  mockUploadFiles.mockResolvedValueOnce(fakeResult(hex));
}

// --- Tests ---

describe("swarmService", () => {
  let tmpDir: string;

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "swarm-svc-test-"));
    vi.spyOn(console, "log").mockImplementation(() => {});
    vi.spyOn(console, "warn").mockImplementation(() => {});
  });

  afterEach(() => {
    fs.rmSync(tmpDir, { recursive: true, force: true });
    vi.restoreAllMocks();
    mockUploadFile.mockReset();
    mockUploadFiles.mockReset();
  });

  // =========================================================================
  // uploadMetadataFolder
  // =========================================================================
  describe("uploadMetadataFolder", () => {
    it("should upload JSON files as a collection and return the bare reference", async () => {
      const dir = path.join(tmpDir, "meta");
      fs.mkdirSync(dir);
      fs.writeFileSync(path.join(dir, "1.json"), '{"name":"token1"}');
      fs.writeFileSync(path.join(dir, "2.json"), '{"name":"token2"}');
      fs.writeFileSync(path.join(dir, "notes.txt"), "skip");

      nextFiles("abc123");

      const result = await uploadMetadataFolder(dir);

      expect(result).toBe("abc123");
      expect(mockUploadFiles).toHaveBeenCalledTimes(1);

      // batch id is the first arg, options pin + push synchronously
      expect(mockUploadFiles.mock.calls[0][0]).toBe("deadbeef");
      expect(mockUploadFiles.mock.calls[0][2]).toEqual(
        expect.objectContaining({ deferred: false, pin: true })
      );

      // Verify only JSON files were included
      const files = mockUploadFiles.mock.calls[0][1] as File[];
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

      nextFile("RefFlag");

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

    it("should upload each image in a flat category individually", async () => {
      createDirStructure(tmpDir, {
        avatar: {
          bodyAcc: ["flag.png", "shield.png"],
        },
      });

      nextFile("RefFlag");
      nextFile("RefShield");

      const results = await uploadImagesGrouped(tmpDir);

      expect(results.totalGroups).toBe(1);
      expect(results.totalItems).toBe(2);

      const group = results.groups[0];
      expect(group.groupName).toBe("avatar_bodyAcc");
      expect(group.parentFolder).toBe("avatar");
      expect(group.category).toBe("bodyAcc");

      expect(mockUploadFile).toHaveBeenCalledTimes(2);
      expect(mockUploadFiles).not.toHaveBeenCalled();

      expect(group.items).toEqual([
        {
          name: "flag.png",
          dir: "",
          ref: "RefFlag",
          url: "https://gw.test/bzz/RefFlag",
        },
        {
          name: "shield.png",
          dir: "",
          ref: "RefShield",
          url: "https://gw.test/bzz/RefShield",
        },
      ]);
    });

    it("should flatten nested subfolders and upload every image individually", async () => {
      createDirStructure(tmpDir, {
        avatar: {
          face: {
            face1: ["eyes.png", "mouth.png"],
            face2: ["nose.png"],
          },
        },
      });

      nextFile("RefEyes");
      nextFile("RefMouth");
      nextFile("RefNose");

      const results = await uploadImagesGrouped(tmpDir);

      expect(results.totalGroups).toBe(1);
      expect(results.totalItems).toBe(3);
      expect(results.groups[0].groupName).toBe("avatar_face");

      // No collection uploads — each nested file is its own upload
      expect(mockUploadFiles).not.toHaveBeenCalled();
      expect(mockUploadFile).toHaveBeenCalledTimes(3);

      expect(results.groups[0].items).toEqual([
        {
          name: "eyes.png",
          dir: "face1",
          ref: "RefEyes",
          url: "https://gw.test/bzz/RefEyes",
        },
        {
          name: "mouth.png",
          dir: "face1",
          ref: "RefMouth",
          url: "https://gw.test/bzz/RefMouth",
        },
        {
          name: "nose.png",
          dir: "face2",
          ref: "RefNose",
          url: "https://gw.test/bzz/RefNose",
        },
      ]);
    });

    it("should handle mixed categories (files at category root and in subdirs)", async () => {
      const catPath = path.join(tmpDir, "avatar", "mixed");
      fs.mkdirSync(catPath, { recursive: true });
      fs.writeFileSync(path.join(catPath, "logo.png"), TINY_PNG);
      const subPath = path.join(catPath, "variant1");
      fs.mkdirSync(subPath);
      fs.writeFileSync(path.join(subPath, "alt.png"), TINY_PNG);

      nextFile("RefLogo");
      nextFile("RefAlt");

      const results = await uploadImagesGrouped(tmpDir);

      expect(results.totalItems).toBe(2);
      expect(results.groups[0].items).toEqual([
        {
          name: "logo.png",
          dir: "",
          ref: "RefLogo",
          url: "https://gw.test/bzz/RefLogo",
        },
        {
          name: "alt.png",
          dir: "variant1",
          ref: "RefAlt",
          url: "https://gw.test/bzz/RefAlt",
        },
      ]);
    });

    it("should throw on duplicate basenames within the same parent folder", async () => {
      createDirStructure(tmpDir, {
        avatar: {
          pants: {
            pants1: ["yellow.png"],
            pants2: ["yellow.png"],
          },
        },
      });

      await expect(uploadImagesGrouped(tmpDir)).rejects.toThrow(
        /Duplicate image names in "avatar\/"[\s\S]*yellow[\s\S]*pants1[\s\S]*pants2/
      );

      // Fail-fast: nothing was uploaded
      expect(mockUploadFile).not.toHaveBeenCalled();
    });

    it("should detect duplicates across categories and NFD/NFC variants", async () => {
      // same basename in two different categories of the same parent,
      // one NFD-encoded (as macOS stores it) and one NFC
      const nfc = "네온옐로우바지";
      const nfd = nfc.normalize("NFD");
      createDirStructure(tmpDir, {
        avatar: {
          pants: [`${nfd}.png`],
          shorts: [`${nfc}.png`],
        },
      });

      await expect(uploadImagesGrouped(tmpDir)).rejects.toThrow(
        "Duplicate image names"
      );
    });

    it("should allow the same basename in different parent folders", async () => {
      createDirStructure(tmpDir, {
        avatar: { skin: ["skin1.png"] },
        thumbnail: { skin: ["skin1.png"] },
      });

      nextFile("RefAvatarSkin");
      nextFile("RefThumbSkin");

      const results = await uploadImagesGrouped(tmpDir);

      expect(results.totalItems).toBe(2);
      expect(results.groups[0].parentFolder).toBe("avatar");
      expect(results.groups[1].parentFolder).toBe("thumbnail");
    });

    it("should upload with pin enabled and synchronous push", async () => {
      createDirStructure(tmpDir, {
        avatar: { bodyAcc: ["item.png"] },
      });

      nextFile("RefItem");

      await uploadImagesGrouped(tmpDir);

      const [batchId, , fileName, opts] = mockUploadFile.mock.calls[0];
      expect(batchId).toBe("deadbeef");
      expect(fileName).toBe("item.png");
      expect(opts).toEqual(
        expect.objectContaining({ pin: true, deferred: false })
      );
    });

    it("should return correct result shape", async () => {
      createDirStructure(tmpDir, {
        avatar: { bodyAcc: ["item.png"] },
      });

      nextFile("RefItem");

      const results = await uploadImagesGrouped(tmpDir);

      expect(results).toHaveProperty("groups");
      expect(results).toHaveProperty("totalItems");
      expect(results).toHaveProperty("totalGroups");
      expect(Array.isArray(results.groups)).toBe(true);

      const g = results.groups[0];
      expect(g).toHaveProperty("groupName");
      expect(g).toHaveProperty("parentFolder");
      expect(g).toHaveProperty("category");
      expect(g).toHaveProperty("items");

      const item = g.items[0];
      expect(item).toHaveProperty("name");
      expect(item).toHaveProperty("dir");
      expect(item).toHaveProperty("ref");
      expect(item).toHaveProperty("url");
    });

    it("should support all image extensions with correct content types", async () => {
      const exts = ["png", "jpg", "jpeg", "gif", "svg", "webp"];
      const catPath = path.join(tmpDir, "parent", "allexts");
      fs.mkdirSync(catPath, { recursive: true });
      for (const ext of exts) {
        // distinct basenames — same-name files would trip the duplicate guard
        fs.writeFileSync(path.join(catPath, `img-${ext}.${ext}`), TINY_PNG);
      }

      for (let i = 0; i < exts.length; i++) {
        nextFile(`RefExt${i}`);
      }

      const results = await uploadImagesGrouped(tmpDir);

      expect(results.totalItems).toBe(exts.length);
      expect(mockUploadFile).toHaveBeenCalledTimes(exts.length);

      // Build a map of uploaded fileName -> contentType passed to uploadFile
      const byName = new Map<string, string>();
      for (const call of mockUploadFile.mock.calls) {
        const fileName = call[2] as string;
        const opts = call[3] as { contentType: string };
        byName.set(fileName, opts.contentType);
      }
      expect(byName.get("img-svg.svg")).toBe("image/svg+xml");
      expect(byName.get("img-jpg.jpg")).toBe("image/jpeg");
      expect(byName.get("img-jpeg.jpeg")).toBe("image/jpeg");
      expect(byName.get("img-png.png")).toBe("image/png");
      expect(byName.get("img-gif.gif")).toBe("image/gif");
      expect(byName.get("img-webp.webp")).toBe("image/webp");
    });
  });
});
