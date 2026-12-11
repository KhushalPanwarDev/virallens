import { PGlite } from "@electric-sql/pglite";
import { vector } from "@electric-sql/pglite/vector";
import pg from "pg";

type Executor = {
  query<T extends object>(sql: string, values?: unknown[]): Promise<{ rows: T[] }>;
};
export type Database = Executor & {
  transaction<T>(work: (client: Executor) => Promise<T>): Promise<T>;
};

export async function connect(): Promise<Database> {
  let db: Database;
  if (process.env.DATABASE_URL) {
    const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
    db = {
      query: (sql, values) => pool.query(sql, values),
      async transaction(work) {
        const client = await pool.connect();
        try {
          await client.query("BEGIN");
          const result = await work(client);
          await client.query("COMMIT");
          return result;
        } catch (error) {
          await client.query("ROLLBACK");
          throw error;
        } finally {
          client.release();
        }
      },
    };
  } else {
    const embedded = new PGlite(process.env.DATA_DIR ?? ".data", { extensions: { vector } });
    db = embedded;
  }
  await db.query("CREATE EXTENSION IF NOT EXISTS vector");
  await db.query(`CREATE TABLE IF NOT EXISTS accounts (
    id uuid PRIMARY KEY, email text UNIQUE NOT NULL, password text NOT NULL,
    revision integer NOT NULL DEFAULT 0
  )`);
  await db.query(`CREATE TABLE IF NOT EXISTS sessions (
    token text PRIMARY KEY, owner uuid NOT NULL REFERENCES accounts ON DELETE CASCADE,
    expires timestamptz NOT NULL
  )`);
  await db.query(`CREATE TABLE IF NOT EXISTS documents (
    id uuid PRIMARY KEY, owner uuid NOT NULL REFERENCES accounts ON DELETE CASCADE,
    name text NOT NULL, version integer NOT NULL DEFAULT 1, pages integer NOT NULL,
    updated_at timestamptz NOT NULL DEFAULT now()
  )`);
  await db.query(`CREATE TABLE IF NOT EXISTS chunks (
    document uuid NOT NULL REFERENCES documents ON DELETE CASCADE,
    ordinal integer NOT NULL, page integer NOT NULL, content text NOT NULL,
    model text NOT NULL, embedding vector NOT NULL,
    PRIMARY KEY (document, ordinal)
  )`);
  await db.query("CREATE INDEX IF NOT EXISTS documents_owner ON documents (owner)");
  return db;
}
