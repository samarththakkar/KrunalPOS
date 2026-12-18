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
CREATE TABLE IF NOT EXISTS printer(id int primary key check(id=1),host text not null,preflight boolean not null);
CREATE TABLE IF NOT EXISTS users(
 id text primary key default 'usr_' || nextval('user_id_seq')::text, login text unique not null, name text not null,
 role text not null check(role in ('owner','cashier')),active boolean not null default true,
 password text not null);
CREATE UNIQUE INDEX IF NOT EXISTS one_owner ON users(role) WHERE role='owner';
CREATE TABLE IF NOT EXISTS sessions(token text primary key, uid text references users, expires timestamptz not null);
CREATE TABLE IF NOT EXISTS products(
 id text primary key default 'prd_' || nextval('product_id_seq')::text,code text unique not null,en text not null,gu text not null,
 brand text not null, category text not null, miracle text not null, hsn text not null,
 weight integer not null, bag integer not null,kg integer not null,active boolean not null,version int not null);
CREATE TABLE IF NOT EXISTS revisions(
 pid text references products, version int not null, staff text not null, date timestamptz default now(),
 bag integer not null,kg integer not null,primary key(pid,version));
CREATE TABLE IF NOT EXISTS bills(
 no serial primary key,op text unique not null,uid text not null references users,staff text not null,
 date timestamptz not null default now(), items jsonb not null, total bigint not null,
 cash bigint not null,online bigint not null,name text not null,
 check(total=cash+online and total>0 and cash>=0 and online>=0));
CREATE INDEX IF NOT EXISTS bill_date ON bills(date);
CREATE INDEX IF NOT EXISTS bill_staff ON bills(uid,no);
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
