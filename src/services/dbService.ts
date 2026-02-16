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
    });
  }
  return pool;
}

export async function ensureTable(): Promise<void> {
  const sql = `
    CREATE TABLE IF NOT EXISTS TB_NFTS (
      id INT AUTO_INCREMENT PRIMARY KEY,
      token_id INT NOT NULL,
      name VARCHAR(255) NOT NULL,
      description TEXT,
      image_cid VARCHAR(255) NOT NULL,
      metadata_cid VARCHAR(255) NOT NULL,
      contract_address VARCHAR(42) NOT NULL,
      tx_hash VARCHAR(66),
      minted_to VARCHAR(42),
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      UNIQUE KEY uq_token_contract (token_id, contract_address)
    )
  `;
  await getPool().execute(sql);
  console.log("✓ TB_NFTS table ensured");
}

export async function insertNFT(record: NFTRecord): Promise<number> {
  const sql = `
    INSERT INTO TB_NFTS (token_id, name, description, image_cid, metadata_cid, contract_address, tx_hash, minted_to)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `;
  const [result] = await getPool().execute(sql, [
    record.tokenId,
    record.name,
    record.description,
    record.imageCID,
    record.metadataCID,
    record.contractAddress,
    record.txHash || null,
    record.mintedTo || null,
  ]);
  return (result as mysql.ResultSetHeader).insertId;
}

export async function insertBatchNFTs(records: NFTRecord[]): Promise<number> {
  if (records.length === 0) return 0;

  const sql = `
    INSERT INTO TB_NFTS (token_id, name, description, image_cid, metadata_cid, contract_address, tx_hash, minted_to)
    VALUES ?
    ON DUPLICATE KEY UPDATE
      name = VALUES(name),
      description = VALUES(description),
      image_cid = VALUES(image_cid),
      metadata_cid = VALUES(metadata_cid),
      tx_hash = VALUES(tx_hash),
      minted_to = VALUES(minted_to)
  `;
  const values = records.map((r) => [
    r.tokenId,
    r.name,
    r.description,
    r.imageCID,
    r.metadataCID,
    r.contractAddress,
    r.txHash || null,
    r.mintedTo || null,
  ]);

  const conn = getPool();
  const [result] = await conn.query(sql, [values]);
  const inserted = (result as mysql.ResultSetHeader).affectedRows;
  console.log(`✓ Inserted ${inserted} NFT records into TB_NFTS`);
  return inserted;
}

export async function getNFTByTokenId(
  tokenId: number,
  contractAddress?: string
): Promise<NFTRecord | null> {
  const sql = contractAddress
    ? "SELECT * FROM TB_NFTS WHERE token_id = ? AND contract_address = ?"
    : "SELECT * FROM TB_NFTS WHERE token_id = ?";
  const params = contractAddress ? [tokenId, contractAddress] : [tokenId];
  const [rows] = await getPool().execute(sql, params);
  const records = rows as any[];
  if (records.length === 0) return null;

  const r = records[0];
  return {
    id: r.id,
    tokenId: r.token_id,
    name: r.name,
    description: r.description,
    imageCID: r.image_cid,
    metadataCID: r.metadata_cid,
    contractAddress: r.contract_address,
    txHash: r.tx_hash,
    mintedTo: r.minted_to,
    createdAt: r.created_at,
  };
}

export async function closePool(): Promise<void> {
  if (pool) {
    await pool.end();
    pool = null;
  }
}
