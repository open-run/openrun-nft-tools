import mysql from "mysql2/promise";
import { config } from "../config";
import { NftWithTokens, NftRecord, NftTokenRecord, ImageRole, Category, Rarity } from "../types";

let pool: mysql.Pool | null = null;

function getPool(): mysql.Pool {
  if (!pool) {
    pool = mysql.createPool({
      host: config.dbHost,
      port: config.dbPort,
      user: config.dbUser,
      password: config.dbPassword,
      database: config.dbName,
      waitForConnections: true,
      connectionLimit: 10,
      supportBigNumbers: true,
      bigNumberStrings: false,
    });
  }
  return pool;
}

export async function ensureTable(): Promise<void> {
  const pool = getPool();
  await pool.execute("DROP TABLE IF EXISTS tb_nft_tokens");
  await pool.execute("DROP TABLE IF EXISTS tb_nfts");

  await pool.execute(`
    CREATE TABLE tb_nfts (
      nft_id         INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
      name           VARCHAR(100) NOT NULL,
      category       ENUM('body_acc','head_acc','ear_acc','top','shoes','face','skin','pants','hair') NOT NULL,
      rarity         ENUM('common','rare','epic') NOT NULL,
      thumbnail_ref  VARCHAR(255) NULL,
      avatar_ref     VARCHAR(255) NULL,
      avatar2_ref    VARCHAR(255) NULL,
      UNIQUE KEY uq_name_category (name, category)
    )
  `);

  await pool.execute(`
    CREATE TABLE tb_nft_tokens (
      token_id       VARCHAR(78) NOT NULL PRIMARY KEY,
      nft_id         INT UNSIGNED NOT NULL,
      image_role     ENUM('thumbnail','avatar','avatar_back') NOT NULL,
      FOREIGN KEY (nft_id) REFERENCES tb_nfts(nft_id),
      UNIQUE KEY uq_nft_role (nft_id, image_role)
    )
  `);

  console.log("✓ tb_nfts and tb_nft_tokens tables ensured");
}

export async function insertBatchNfts(records: NftWithTokens[]): Promise<number> {
  if (records.length === 0) return 0;

  const conn = getPool();
  let totalTokens = 0;

  for (const rec of records) {
    const nft = rec.nft;
    const [result] = await conn.execute(
      `INSERT INTO tb_nfts (name, category, rarity, thumbnail_ref, avatar_ref, avatar2_ref)
       VALUES (?, ?, ?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE
         rarity = VALUES(rarity),
         thumbnail_ref = VALUES(thumbnail_ref),
         avatar_ref = VALUES(avatar_ref),
         avatar2_ref = VALUES(avatar2_ref)`,
      [
        nft.name,
        nft.category,
        nft.rarity,
        nft.thumbnailRef,
        nft.avatarRef,
        nft.avatar2Ref,
      ]
    );

    const nftId = (result as mysql.ResultSetHeader).insertId;

    for (const token of rec.tokens) {
      await conn.execute(
        `INSERT INTO tb_nft_tokens (token_id, nft_id, image_role)
         VALUES (?, ?, ?)
         ON DUPLICATE KEY UPDATE
           image_role = VALUES(image_role)`,
        [token.tokenId.toString(), nftId, token.imageRole]
      );
      totalTokens++;
    }
  }

  console.log(`✓ Inserted ${records.length} NFT rows (${totalTokens} tokens) into tb_nfts/tb_nft_tokens`);
  return records.length;
}

export async function getNftByTokenId(
  tokenId: bigint
): Promise<NftWithTokens | null> {
  const pool = getPool();
  const [rows] = await pool.execute(
    `SELECT o.*, t.token_id, t.image_role
     FROM tb_nfts o
     JOIN tb_nft_tokens t ON o.nft_id = t.nft_id
     WHERE t.nft_id = (
       SELECT nft_id FROM tb_nft_tokens WHERE token_id = ?
     )`,
    [tokenId.toString()]
  );

  const records = rows as any[];
  if (records.length === 0) return null;

  const r = records[0];
  const nft: NftRecord = {
    name: r.name,
    category: r.category as Category,
    rarity: r.rarity as Rarity,
    thumbnailRef: r.thumbnail_ref,
    avatarRef: r.avatar_ref,
    avatar2Ref: r.avatar2_ref,
  };

  const tokens: NftTokenRecord[] = records.map((row: any) => ({
    tokenId: BigInt(row.token_id),
    imageRole: row.image_role as ImageRole,
  }));

  return { nft, tokens };
}

export async function closePool(): Promise<void> {
  if (pool) {
    await pool.end();
    pool = null;
  }
}
