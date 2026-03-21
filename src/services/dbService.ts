import mysql from "mysql2/promise";
import { config } from "../config";
import { NFTRecord } from "../types";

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
  await pool.execute("DROP TABLE IF EXISTS tb_nfts");
  const sql = `
    CREATE TABLE tb_nfts (
      token_id VARCHAR(78) NOT NULL PRIMARY KEY,
      name VARCHAR(32) NOT NULL,
      description VARCHAR(128) NULL,
      category ENUM('body_acc','head_acc','ear_acc','top','shoes','face','skin','pants','hair') NOT NULL,
      rarity ENUM('common','rare','epic') NOT NULL,
      thumbnail_cid VARCHAR(255) NULL,
      avatar_cid VARCHAR(255) NULL
    )
  `;
  await pool.execute(sql);
  console.log("✓ tb_nfts table ensured");
}

export async function insertBatchNFTs(records: NFTRecord[]): Promise<number> {
  if (records.length === 0) return 0;

  const sql = `
    INSERT INTO tb_nfts (token_id, name, description, category, rarity, thumbnail_cid, avatar_cid)
    VALUES ?
    ON DUPLICATE KEY UPDATE
      name = VALUES(name),
      description = VALUES(description),
      category = VALUES(category),
      rarity = VALUES(rarity),
      thumbnail_cid = VALUES(thumbnail_cid),
      avatar_cid = VALUES(avatar_cid)
  `;
  const values = records.map((r) => [
    r.tokenId.toString(),
    r.name,
    r.description,
    r.category,
    r.rarity,
    r.thumbnailCid,
    r.avatarCid,
  ]);

  const conn = getPool();
  const [result] = await conn.query(sql, [values]);
  const inserted = (result as mysql.ResultSetHeader).affectedRows;
  console.log(`✓ Inserted ${inserted} NFT records into tb_nfts`);
  return inserted;
}

export async function getNFTByTokenId(
  tokenId: bigint
): Promise<NFTRecord | null> {
  const sql = "SELECT * FROM tb_nfts WHERE token_id = ?";
  const [rows] = await getPool().execute(sql, [tokenId.toString()]);
  const records = rows as any[];
  if (records.length === 0) return null;

  const r = records[0];
  return {
    tokenId: BigInt(r.token_id),
    name: r.name,
    description: r.description,
    category: r.category,
    rarity: r.rarity,
    thumbnailCid: r.thumbnail_cid,
    avatarCid: r.avatar_cid,
  };
}

export async function closePool(): Promise<void> {
  if (pool) {
    await pool.end();
    pool = null;
  }
}
