import { PGlite } from "@electric-sql/pglite";
import pg from "pg";
import { mkdirSync } from "node:fs";
import { resolve } from "node:path";
export type Query = <T = any>(sql: string, args?: any[]) => Promise<T[]>;
export type DB = {
  query: Query;
  tx: <T>(fn: (q: Query) => Promise<T>) => Promise<T>;
  close: () => Promise<void>;
};
const schema = `
CREATE SEQUENCE IF NOT EXISTS user_id_seq;
CREATE SEQUENCE IF NOT EXISTS product_id_seq;
CREATE TABLE IF NOT EXISTS users(
 id text primary key default 'usr_' || nextval('user_id_seq')::text, mobile text unique not null, name text not null,
 role text not null check(role in ('owner','cashier')),active boolean not null default true,
 password text not null, session_id text);
ALTER TABLE users ADD COLUMN IF NOT EXISTS session_id text;
CREATE TABLE IF NOT EXISTS products(
 id text primary key default 'prd_' || nextval('product_id_seq')::text,code text unique not null,gu text not null,
 weight integer not null default 50000,bag integer not null,kg integer not null,active boolean not null);
ALTER TABLE products ADD COLUMN IF NOT EXISTS weight integer not null default 50000;
CREATE TABLE IF NOT EXISTS bills(
 no serial primary key,op text unique not null,uid text not null references users,staff text not null,
 date timestamptz not null default now(), items jsonb not null, total bigint not null,
 cash bigint not null,online bigint not null,name text not null,
 check(total=cash+online and total>0 and cash>=0 and online>=0));
CREATE INDEX IF NOT EXISTS bill_date ON bills(date);
CREATE INDEX IF NOT EXISTS bill_staff ON bills(uid,no);
CREATE TABLE IF NOT EXISTS bill_edits(
 id serial primary key,
 bill_no integer not null references bills(no),
 edited_by text not null,
 edited_at timestamptz not null default now(),
 old_total bigint not null,
 new_total bigint not null,
 old_items jsonb not null,
 new_items jsonb not null,
 old_cash bigint not null default 0,
 new_cash bigint not null default 0,
 old_online bigint not null default 0,
 new_online bigint not null default 0,
 old_name text not null default '',
 new_name text not null default '');
CREATE INDEX IF NOT EXISTS bill_edits_no ON bill_edits(bill_no, edited_at desc);
`;
export async function connect(
  url = process.env.DATABASE_URL,
  folder = process.env.DATA_DIR || "data",
  unpooledUrl = url && url === process.env.DATABASE_URL
    ? process.env.DATABASE_URL_UNPOOLED
    : undefined,
): Promise<DB> {
  if (url) {
    if (unpooledUrl) {
      // Run DDL/schema initialization on the direct (unpooled) connection per Neon best practices.
      const client = new pg.Client({
        connectionString: unpooledUrl,
        connectionTimeoutMillis: 15000,
      });
      await client.connect();
      try {
        await client.query(schema);
      } finally {
        await client.end();
      }
    }
    const pool = new pg.Pool({
      connectionString: url,
      max: 8,
      idleTimeoutMillis: 30000,
      connectionTimeoutMillis: 15000,
    });
    pool.on("error", (err) => {
      console.error("Postgres pool error", err.message);
    });
    if (!unpooledUrl) await pool.query(schema);
    return {
      query: async (sql, args) => (await pool.query(sql, args)).rows,
      close: () => pool.end(),
      tx: async (fn) => {
        const c = await pool.connect();
        let broken = false;
        try {
          await c.query("begin");
          const result = await fn(async (s, a) => (await c.query(s, a)).rows);
          await c.query("commit");
          return result;
        } catch (e) {
          await c.query("rollback").catch(() => {
            broken = true;
          });
          throw e;
        } finally {
          c.release(broken);
        }
      },
    };
  }
  if (folder !== "memory://")
    mkdirSync(resolve(folder), { recursive: true, mode: 0o700 });
  const db = new PGlite(folder);
  await db.exec(schema);
  return {
    query: async <T>(s: string, a?: any[]) => (await db.query<T>(s, a)).rows,
    tx: (fn) =>
      db.transaction((t) =>
        fn(async <T>(s: string, a?: any[]) => (await t.query<T>(s, a)).rows),
      ),
    close: () => db.close(),
  };
}
