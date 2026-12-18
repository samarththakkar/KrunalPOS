import { Router } from "express";
import { createConnection } from "node:net";
import { rateLimit } from "express-rate-limit";
import { z } from "zod";
import { privateHost, esc } from "../src/esc";
import type { DB } from "./db";
export type Status =
  | "CONNECTED"
  | "SENT"
  | "UNREACHABLE"
  | "UNCERTAIN"
  | "PAPER"
  | "COVER"
  | "FAULT"
  | "NO_STATUS";
export function send(
  host: string,
  port: number,
  data?: Uint8Array,
  deadline = 6500,
  statusCheck = false,
): Promise<Status> {
  return new Promise((resolve) => {
    const socket = createConnection({ host, port });
    let started = false,
      done = false,
      checking = false;
    let checkTimer: NodeJS.Timeout;
    const finish = (s: Status) => {
      if (done) return;
      done = true;
      clearTimeout(clock);
      clearTimeout(checkTimer);
      socket.destroy();
      resolve(s);
    };
    const fail = () =>
      finish(started ? "UNCERTAIN" : checking ? "NO_STATUS" : "UNREACHABLE");
    const clock = setTimeout(fail, deadline);
    socket.on("error", fail).on("close", fail);
    function transmit() {
      if (done) return;
      if (!data) return finish("CONNECTED");
      started = true;
      socket.write(data, (err) => {
        if (err) return fail();
        setTimeout(() => {
          if (!done) socket.end(() => finish("SENT"));
        }, 240);
      });
    }
    socket.once("connect", () => {
      if (!statusCheck) return transmit();
      // Epson ESC/POS DLE EOT 2 then 1. No receipt bytes until both responses are valid.
      checking = true;
      checkTimer = setTimeout(fail, 2400);
      function query(n: number) {
        socket.once("data", (buf) => {
          if (done) return;
          if (buf.length !== 1 || (buf[0] & 0x93) !== 0x12)
            return finish("NO_STATUS");
          if (n === 2) {
            if (buf[0] & 4) return finish("COVER");
            if (buf[0] & 32) return finish("PAPER");
            if (buf[0] & 72) return finish("FAULT");
            return query(1);
          }
          if (buf[0] & 8) return finish("FAULT");
          clearTimeout(checkTimer);
          checking = false;
          transmit();
        });
        socket.write(Buffer.from([16, 4, n]));
      }
      query(2);
    });
  });
}
export function bridge(db: DB) {
  const r = Router(),
    envIP = process.env.PRINTER_IP || "";
  const current = async () =>
    envIP
      ? { host: envIP, check: process.env.PRINTER_STATUS === "true" }
      : (
          await db.query(
            'select host,preflight as "check" from printer where id=1',
          )
        )[0] || { host: "", check: false };
  let busy = false;
  r.get("/", async (_, res) => {
    const { host, check } = await current();
    res.json({
      ready: privateHost(host),
      host: privateHost(host) ? host : "",
      check,
      editable: !envIP && res.locals.local && res.locals.user.role === "owner",
    });
  });
  r.post("/configure", async (req, res) => {
    if (envIP || !res.locals.local || res.locals.user.role !== "owner")
      return res.status(403).json({ error: "FORBIDDEN" });
    const { host, check } = z
      .object({
        host: z.string().refine((v) => !v || privateHost(v)),
        check: z.boolean(),
      })
      .parse(req.body);
    await db.query(
      "insert into printer values(1,$1,$2) on conflict(id) do update set host=$1,preflight=$2",
      [host, check],
    );
    res.json({ host, check });
  });
  r.post(
    "/",
    rateLimit({ windowMs: 60000, limit: 45, message: { error: "LIMIT" } }),
    async (req, res) => {
      const { host, check } = await current();
      if (!privateHost(host)) return res.json({ status: "UNCONFIGURED" });
      if (busy) return res.json({ status: "BUSY" });
      const { bits, width, cut } = z
        .object({
          bits: z.base64().min(4).max(1440000).optional(),
          width: z.union([z.literal(384), z.literal(512), z.literal(576)]),
          cut: z.boolean(),
        })
        .parse(req.body);
      let bytes: Uint8Array | undefined;
      try {
        if (bits) bytes = esc(Buffer.from(bits, "base64"), width, cut);
      } catch {
        return res.json({ status: "SIZE" });
      }
      busy = true;
      try {
        res.json({ status: await send(host, 9100, bytes, 18000, check) });
      } finally {
        busy = false;
      }
    },
  );
  return r;
}
