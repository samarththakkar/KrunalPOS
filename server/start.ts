import express from "express";
import dotenv from "dotenv";
import { readFileSync } from "node:fs";
import { createServer as http } from "node:http";
import { createServer as https } from "node:https";
import { parseEnv } from "@neon/env";
import neonConfig from "../neon";
import { Server } from "socket.io";
import { connect, type DB } from "./db";
import { appFor } from "./api";

dotenv.config({ path: [".env.local", ".env"], quiet: true });

const postgres = process.env.DATABASE_URL
  ? process.env.DATABASE_URL_UNPOOLED
    ? parseEnv(neonConfig, ["DATABASE_URL", "DATABASE_URL_UNPOOLED"]).postgres
    : {
        ...parseEnv(neonConfig, ["DATABASE_URL"]).postgres,
        databaseUrlUnpooled: undefined,
      }
  : undefined;

const behindProxy =
  process.env.SECURE_COOKIE === "true" || process.env.RENDER === "true";
const host = process.env.HOST || (process.env.RENDER === "true" ? "0.0.0.0" : "127.0.0.1"),
  port = Number(process.env.PORT || 4387);
const { TLS_KEY, TLS_CERT } = process.env;
if (
  !["127.0.0.1", "::1", "localhost"].includes(host) &&
  !(TLS_CERT && TLS_KEY) &&
  !behindProxy
) {
  throw Error(
    "Use TLS_CERT and TLS_KEY for a network listener. Default mode is local only.",
  );
}
async function connectWithRetry(attempts = 5) {
  for (let i = 1; i <= attempts; i++) {
    try {
      return await connect(
        postgres?.databaseUrl,
        undefined,
        postgres?.databaseUrlUnpooled,
      );
    } catch (e) {
      if (i === attempts) throw e;
      console.warn(
        `Database connect attempt ${i}/${attempts} failed, retrying in 2s…`,
        e instanceof Error ? e.message : e,
      );
      await new Promise((r) => setTimeout(r, 2000));
    }
  }
  throw Error("Database connection failed");
}
const rootApp = express();
rootApp.disable("x-powered-by");
rootApp.get("/health", (_, res) => res.status(200).json({ ok: true }));

let dbInstance: DB | undefined;
let innerApp: ReturnType<typeof appFor> | undefined;
let io: Server | undefined;

const dbReady = connectWithRetry().then((db) => {
  dbInstance = db;
  innerApp = appFor(db, (type) => {
    io?.emit("ksa:change", { type });
  });
  return innerApp;
});
dbReady.catch((e) => {
  console.error("Fatal database startup error:", e);
  process.exit(1);
});

rootApp.use(async (req, res, next) => {
  try {
    const app = innerApp || (await dbReady);
    app(req, res, next);
  } catch (e) {
    next(e);
  }
});

const server =
  TLS_KEY && TLS_CERT
    ? https({ key: readFileSync(TLS_KEY), cert: readFileSync(TLS_CERT) }, rootApp)
    : http(rootApp);
io = new Server(server, {
  cors: {
    origin: ["capacitor://localhost", "https://localhost"],
    methods: ["GET", "POST"],
  },
});
server.listen(port, host, () =>
  console.log(
    "Krunal Sales Agency • " +
      (TLS_KEY ? "https" : "http") +
      "://" +
      host +
      ":" +
      port,
  ),
);
for (const signal of ["SIGTERM", "SIGINT"])
  process.once(signal, () => {
    io?.close();
    server.close(async () => {
      if (dbInstance) await dbInstance.close();
      process.exit(0);
    });
  });
