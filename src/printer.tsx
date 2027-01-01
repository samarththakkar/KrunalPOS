import { useState, useEffect, useRef } from "react";
import { registerPlugin, Capacitor } from "@capacitor/core";
import { createPortal } from "react-dom";
import {
  Cable,
  Printer,
  Settings2,
  CheckCircle,
  Plus,
  Pencil,
  RefreshCw,
  Wifi,
  MessageCircle,
  Trash2,
} from "lucide-react";
import { Head, useShop, Field } from "./ui";
import { api, native, type Translate } from "./api";
import { esc, privateHost } from "./esc";
import { receiptRows, raster, base64 } from "./receipt";
import { type Bill, type BillEdit, stamp, money } from "./model";
type Config = {
  route: "system" | "lan" | "bridge" | "bt";
  width: 384 | 512 | 576;
  host: string;
  address: string;
  cut: boolean;
};
const android = Capacitor.getPlatform() === "android";
const Thermal = registerPlugin<{
  send(o: {
    host: string;
    bt: boolean;
    data?: string;
  }): Promise<{ status: string }>;
  devices(): Promise<{ devices: { name: string; address: string }[] }>;
  system(): Promise<{ status: string }>;
}>("Thermal");
function read(): Config {
  try {
    const s = JSON.parse(localStorage.printer);
    if (s && s.route) return s;
  } catch {}
  return { route: "system", width: 576, host: "", address: "", cut: false };
}
function result(s: string, t: Translate) {
  const messages: Record<string, string> = {
    PAPER: t(
      "Replace the paper roll. No receipt sent.",
      "કાગળનો રોલ બદલો. રસીદ મોકલાઈ નથી.",
    ),
    COVER: t(
      "Close the printer cover. No receipt sent.",
      "પ્રિન્ટરનું ઢાંકણું બંધ કરો. રસીદ મોકલાઈ નથી.",
    ),
    FAULT: t(
      "Printer offline or reporting a fault. No receipt sent.",
      "પ્રિન્ટર બંધ છે અથવા તેમાં ખામી છે. રસીદ મોકલાઈ નથી.",
    ),
    NO_STATUS: t(
      "No valid status response. Check the model and status setting. No receipt sent.",
      "પ્રિન્ટરનો જવાબ મળ્યો નથી. સેટિંગ તપાસો. રસીદ મોકલાઈ નથી.",
    ),
    CONFIGURED: t(
      "Printer settings saved on the shop server.",
      "સર્વરમાં સેટિંગ સાચવ્યું.",
    ),
    CONNECTED: t(
      "Connection opened. Print a test to check paper and Gujarati.",
      "કનેક્શન થયું. કાગળ અને ગુજરાતી માટે પરીક્ષણ કરો.",
    ),
    SENT: t(
      "Data sent. Check the paper before printing another copy.",
      "માહિતી મોકલી. બીજી નકલ પહેલાં કાગળ તપાસો.",
    ),
    DIALOG: t(
      "Check the system print window and the paper.",
      "પ્રિન્ટ વિન્ડો અને કાગળ તપાસો.",
    ),
    BUSY: t(
      "Printer busy. Wait for the current job.",
      "પ્રિન્ટર વ્યસ્ત છે. થોડી વાર રાહ જુઓ.",
    ),
    UNREACHABLE: t(
      "Cannot connect. Check power, network, address or pairing. No data sent.",
      "કનેક્શન નથી. વીજળી, નેટવર્ક, સરનામું અથવા જોડાણ તપાસો. માહિતી મોકલાઈ નથી.",
    ),
    UNCERTAIN: t(
      "Delivery unknown. Check the printer and queue before retrying.",
      "પ્રિન્ટની ખાતરી નથી. ફરી પ્રયાસ કરતાં પહેલાં પ્રિન્ટર અને કતાર તપાસો.",
    ),
    UNCONFIGURED: t(
      "Set a private printer IP on the shop server first.",
      "સર્વરમાં પ્રિન્ટરનું ખાનગી સરનામું સેટ કરો.",
    ),
    SIZE: t(
      "Receipt too long. Use system printing.",
      "બિલ લાંબું છે. સિસ્ટમ પ્રિન્ટ વાપરો.",
    ),
    FONT: t(
      "Gujarati font unavailable. Reload and try again.",
      "ગુજરાતી ફોન્ટ મળ્યો નથી. ફરી લોડ કરો.",
    ),
    PERMISSION: t(
      "Allow nearby devices and turn Bluetooth on.",
      "બ્લૂટૂથ ચાલુ કરો અને પરવાનગી આપો.",
    ),
    FAILED: t(
      "Print window unavailable. Check device settings.",
      "પ્રિન્ટ વિન્ડો ખૂલી નથી. સેટિંગ તપાસો.",
    ),
  };
  return messages[s] || messages.UNCERTAIN;
}
function Paper({ bill }: { bill?: Bill }) {
  return (
    <article lang="gu" className="paper">
      {receiptRows(bill).map((r, i) =>
        r.style === "rule" ? (
          <hr key={i} />
        ) : (
          <div className={r.style || "normal"} key={i}>
            <span>{r.l}</span>
            {r.r && <strong>{r.r}</strong>}
          </div>
        ),
      )}
    </article>
  );
}
let printing = false;
export function PrinterPage() {
  return <Output />;
}
export function Receipt({ bill, back }: { bill: Bill; back: () => void }) {
  return <Output bill={bill} back={back} />;
}
function Output({ bill, back }: { bill?: Bill; back?: () => void }) {
  const { user, t, go, editBill } = useShop();
  const owner = user.role === "owner";
  const [cfg, config] = useState(read),
    [status, set] = useState(""),
    [busy, lock] = useState(false),
    [bridge, host] = useState(""),
    [paired, devices] = useState<{ name: string; address: string }[]>([]);
  const [settings, show] = useState(!bill),
    [confirm, ask] = useState(false),
    [history, setHistory] = useState<BillEdit[]>([]);
  const key = bill ? "receipt-" + bill.op : "";
  const [attempt, tried] = useState(key ? localStorage.getItem(key) || "" : "");
  const [editable, allow] = useState(false),
    [draft, ip] = useState(""),
    [check, tick] = useState(false),
    [preflight, checked] = useState(false);
  const route = owner ? cfg.route : bridge ? "bridge" : cfg.route;
  const dirty = owner && (draft !== bridge || check !== preflight);
  async function configure() {
    lock(true);
    try {
      const v = await api("printer/configure", { host: draft, check });
      host(v.host);
      checked(v.check);
      set("CONFIGURED");
    } catch {
      set("UNCONFIGURED");
    } finally {
      lock(false);
    }
  }
  const alive = useRef(true);
  useEffect(() => {
    if (!bill) {
      setHistory([]);
      return;
    }
    let live = true;
    api<BillEdit[]>(`bills/${bill.no}/history`)
      .then((h) => {
        if (live && Array.isArray(h)) setHistory(h);
      })
      .catch(() => {
        if (live) setHistory([]);
      });
    return () => {
      live = false;
    };
  }, [bill?.no, bill?.total]);
  useEffect(() => {
    alive.current = true;
    api("printer")
      .then((s) => {
        host(s.host);
        allow(s.editable);
        ip(s.host);
        tick(!!s.check);
        checked(!!s.check);
      })
      .catch(() => {});
    return () => {
      alive.current = false;
    };
  }, []);
  const options = {
    system: t("System print / PDF", "સિસ્ટમ પ્રિન્ટ / PDF"),
    bridge: t("Shop server · LAN", "દુકાનનું સર્વર · LAN"),
    lan: t("Direct Wi-Fi / LAN", "સીધું Wi-Fi / LAN"),
    bt: t("Paired Bluetooth · Android", "જોડાયેલ બ્લૂટૂથ · એન્ડ્રોઇડ"),
  };
  function change(diff: Partial<Config>) {
    const next = { ...cfg, ...diff };
    set("");
    config(next);
    localStorage.printer = JSON.stringify(next);
  }
  const ok =
    route === "system" ||
    (route === "bridge" && !!bridge && !dirty) ||
    (route === "lan" && privateHost(cfg.host)) ||
    (route === "bt" && !!cfg.address);
  const printTest = settings;
  const paper = printTest ? undefined : bill;
  async function run(probe = false, overrideRoute = route) {
    if (printing || (!overrideRoute && !ok)) return;
    if (!probe && paper && localStorage.getItem(key) && !confirm) {
      ask(true);
      return;
    }
    ask(false);
    printing = true;
    lock(true);
    set("");
    let sent = false,
      s = "UNREACHABLE";
    function mark() {
      sent = true;
      if (paper) {
        localStorage.setItem(key, "UNCERTAIN");
        tried("UNCERTAIN");
      }
    }
    try {
      if (overrideRoute === "system") {
        await document.fonts.ready;
        mark();
        if (native) s = (await Thermal.system()).status;
        else {
          window.print();
          s = "DIALOG";
        }
      } else {
        const bits = probe ? undefined : await raster(paper, cfg.width);
        if (!alive.current) return;
        if (!probe) mark();
        if (overrideRoute === "bridge") {
          s = (
            await api("printer/", {
              bits: bits ? base64(bits) : undefined,
              width: cfg.width,
              cut: cfg.cut,
            })
          ).status;
        } else {
          s = (
            await Thermal.send({
              host: overrideRoute === "bt" ? cfg.address : cfg.host,
              bt: overrideRoute === "bt",
              data: bits ? base64(esc(bits, cfg.width, cfg.cut)) : undefined,
            })
          ).status;
        }
      }
    } catch (e) {
      const why = e instanceof Error ? e.message : "";
      s = ["FONT", "SIZE", "PERMISSION"].includes(why)
        ? why
        : sent
          ? "UNCERTAIN"
          : "UNREACHABLE";
    } finally {
      if (paper && sent) {
        if (["SENT", "DIALOG", "UNCERTAIN"].includes(s)) {
          localStorage.setItem(key, s);
          tried(s);
        } else if (attempt) localStorage.setItem(key, attempt);
        else {
          localStorage.removeItem(key);
          tried("");
        }
      }
      set(s);
      lock(false);
      printing = false;
    }
  }
  async function checkCashierPrinter() {
    if (busy) return;
    if (route !== "system") {
      await run(true, route);
      return;
    }
    lock(true);
    set("");
    try {
      const s = await api("printer");
      host(s.host);
      if (s.host) {
        lock(false);
        await run(true, "bridge");
        return;
      }
      set("UNCONFIGURED");
    } catch {
      set("UNREACHABLE");
    } finally {
      lock(false);
    }
  }
  return (
    <>
      <Head
        title={
          settings
            ? owner
              ? t("Printer setup", "પ્રિન્ટર સેટિંગ")
              : t("Printer check", "પ્રિન્ટર તપાસ")
            : t("Saved bill", "સાચવેલું બિલ") + " #" + bill?.no
        }
        back={
          settings && bill
            ? () => {
                show(false);
                set("");
              }
            : back
        }
      />
      <div className={settings ? "stack" : "split print-layout"}>
        <div className="panel stack">
          {settings ? (
            owner ? (
              <>
              <h2>{t("Connection", "કનેક્શન")}</h2>
              <label>
                {t("Print using", "પ્રિન્ટ કરવાની રીત")}
                <select
                  value={cfg.route}
                  disabled={busy}
                  onChange={(e) =>
                    change({ route: e.target.value as Config["route"] })
                  }
                >
                  {Object.entries(options)
                    .filter(
                      ([k]) =>
                        k === "system" ||
                        k === "bridge" ||
                        (k === "lan" && native) ||
                        (k === "bt" && android),
                    )
                    .map(([k, v]) => (
                      <option key={k} value={k}>
                        {v}
                      </option>
                    ))}
                </select>
              </label>
              {cfg.route === "bridge" &&
                (editable ? (
                  <div className="stack">
                    <Field
                      title={t(
                        "Printer IPv4 address · port 9100",
                        "પ્રિન્ટર IP સરનામું · પોર્ટ 9100",
                      )}
                      value={draft}
                      disabled={busy}
                      placeholder="192.168.1.45"
                      onChange={(e) => {
                        ip(e.target.value.trim());
                        set("");
                      }}
                    />
                    <label className="check">
                      <input
                        type="checkbox"
                        disabled={busy}
                        checked={check}
                        onChange={(e) => tick(e.target.checked)}
                      />
                      {t(
                        "Check paper and cover before sending",
                        "મોકલતાં પહેલાં કાગળ અને ઢાંકણું તપાસો",
                      )}
                    </label>
                    <small>
                      {t(
                        "Enable only for printers supporting DLE EOT 1 and 2.",
                        "ફક્ત DLE EOT 1 અને 2 ધરાવતા પ્રિન્ટર માટે ચાલુ કરો.",
                      )}
                    </small>
                    <button
                      className="primary"
                      disabled={
                        !dirty || busy || (!!draft && !privateHost(draft))
                      }
                      onClick={configure}
                    >
                      {t("Save printer address", "સરનામું સાચવો")}
                    </button>
                  </div>
                ) : (
                  <p>
                    {bridge
                      ? bridge + " · TCP 9100"
                      : result("UNCONFIGURED", t)}
                  </p>
                ))}
              {cfg.route === "lan" && (
                <Field
                  title={t(
                    "Printer IPv4 address · port 9100",
                    "પ્રિન્ટર IP સરનામું · પોર્ટ 9100",
                  )}
                  placeholder="192.168.1.45"
                  disabled={busy}
                  value={cfg.host}
                  onChange={(e) => change({ host: e.target.value.trim() })}
                />
              )}
              {cfg.route === "bt" && (
                <>
                  <button
                    disabled={busy}
                    onClick={async () => {
                      try {
                        const list = await Thermal.devices();
                        devices(list.devices);
                        set(list.devices.length ? "" : "PERMISSION");
                      } catch {
                        set("PERMISSION");
                      }
                    }}
                  >
                    {t("List paired printers", "જોડાયેલ પ્રિન્ટર શોધો")}
                  </button>
                  <select
                    disabled={busy}
                    value={cfg.address}
                    onChange={(e) => change({ address: e.target.value })}
                  >
                    <option value="">
                      {t("Select printer", "પ્રિન્ટર પસંદ કરો")}
                    </option>
                    {cfg.address &&
                      !paired.some((v) => v.address === cfg.address) && (
                        <option>{cfg.address}</option>
                      )}
                    {paired.map((v) => (
                      <option key={v.address} value={v.address}>
                        {v.name} · {v.address}
                      </option>
                    ))}
                  </select>
                </>
              )}
              <label>
                {t("Paper / printable width", "કાગળ / પ્રિન્ટની પહોળાઈ")}
                <select
                  value={cfg.width}
                  disabled={busy}
                  onChange={(e) =>
                    change({ width: Number(e.target.value) as Config["width"] })
                  }
                >
                  <option value={576}>3 inch (76 mm) · 576</option>
                  <option value={512}>3 inch (76 mm) · 512</option>
                  <option value={384}>2 inch (58 mm) · 384</option>
                </select>
              </label>
              {cfg.route !== "system" ? (
                <>
                  <label className="check">
                    <input
                      type="checkbox"
                      disabled={busy}
                      checked={cfg.cut}
                      onChange={(e) => change({ cut: e.target.checked })}
                    />
                    {t(
                      "Auto-cut on supported printers",
                      "કટર હોય તો કાગળ કાપો",
                    )}
                  </label>
                  <small>
                    {t(
                      "Use only with a compatible ESC/POS raster printer. A connection check cannot detect paper jams.",
                      "ESC/POS રાસ્ટર પ્રિન્ટર માટે. કનેક્શન તપાસથી કાગળ અટક્યો છે કે નહીં તે જાણી શકાતું નથી.",
                    )}
                  </small>
                  <button disabled={!ok || busy} onClick={() => run(true)}>
                    <Cable size={18} />
                    {t("Check connection", "કનેક્શન તપાસો")}
                  </button>
                </>
              ) : (
                <small>
                  {t(
                    "Select a printer and matching paper in the system dialog.",
                    "પ્રિન્ટ વિન્ડોમાં પ્રિન્ટર અને કાગળ પસંદ કરો.",
                  )}
                </small>
              )}
            </>
            ) : (
              <>
                <h2>{t("Connection", "કનેક્શન")}</h2>
                <p>
                  {bridge
                    ? bridge + " · TCP 9100"
                    : route === "lan" && cfg.host
                      ? cfg.host + " · TCP 9100"
                      : route === "bt" && cfg.address
                        ? cfg.address
                        : result("UNCONFIGURED", t)}
                </p>
                <button
                  className="primary"
                  disabled={busy}
                  onClick={checkCashierPrinter}
                >
                  <Cable size={18} />
                  {busy
                    ? t("Please wait…", "રાહ જુઓ…")
                    : t("Check connection", "કનેક્શન તપાસો")}
                </button>
              </>
            )
          ) : (
            <>
              <div className="row">
                <span className="badge">
                  <CheckCircle />
                </span>
                <div>
                  <b>{t("Sale recorded", "વેચાણ નોંધાયું")}</b>
                  <small>
                    {t(
                      "Reprinting keeps this bill number.",
                      "ફરી પ્રિન્ટથી બિલ નંબર બદલાતો નથી.",
                    )}
                  </small>
                </div>
              </div>
              {owner && (
                <button
                  disabled={busy}
                  onClick={() => {
                    show(true);
                    set("");
                    ask(false);
                  }}
                >
                  <Settings2 size={17} />
                  {options[route]}
                </button>
              )}
            </>
          )}
          {confirm ? (
            <>
              <div className="error">
                {t(
                  "Check the printer first. Send another copy?",
                  "પહેલાં પ્રિન્ટર તપાસો. બીજી નકલ મોકલવી છે?",
                )}
              </div>
              <div className="row">
                <button onClick={() => ask(false)}>
                  {t("Cancel", "રદ કરો")}
                </button>
                <button className="primary" onClick={() => run()}>
                  {t("Send copy", "નકલ મોકલો")}
                </button>
              </div>
            </>
          ) : (
            (!settings || owner) && (
              <button
                className="accent"
                disabled={!ok || busy}
                onClick={() => run()}
              >
                <Printer size={18} />
                {busy
                  ? t("Please wait…", "રાહ જુઓ…")
                  : settings
                    ? t("Print test receipt", "પરીક્ષણ પ્રિન્ટ કરો")
                    : attempt
                      ? t("Reprint", "ફરી પ્રિન્ટ કરો")
                      : t("Print bill", "બિલ પ્રિન્ટ કરો")}
              </button>
            )
          )}
          {(status || (!settings && attempt)) && (
            <p className="info" role="status">
              {result(status || attempt, t)}
            </p>
          )}
          {!settings && bill && (
            <div className="stack">
              <button
                type="button"
                disabled={busy}
                onClick={() => {
                  const itemsText = bill.items
                    .map(
                      (i) =>
                        `• ${i.gu}: ${i.qty / 1000} ${i.unit === "bag" ? "bag" : "kg"} × ${money(i.rate)} = ${money(i.amount)}`,
                    )
                    .join("\n");
                  const text = [
                    `*Bill #${bill.no}*`,
                    `Date: ${stamp(bill.date)}`,
                    itemsText,
                    `Total: ${money(bill.total)}`,
                    bill.cash > 0 ? `Cash: ${money(bill.cash)}` : "",
                    bill.online > 0 ? `Online: ${money(bill.online)}` : "",
                  ]
                    .filter(Boolean)
                    .join("\n");
                  const mob = (bill.customerMobile || "").replace(/\D/g, "");
                  window.open(
                    `https://wa.me/${mob.length === 10 ? "91" + mob : ""}?text=${encodeURIComponent(text)}`,
                    "_blank",
                  );
                }}
              >
                <MessageCircle size={16} />
                {t("Send on WhatsApp", "WhatsApp પર મોકલો")}
              </button>
              {(owner || bill.staffId === user.id) && (
                <button disabled={busy} onClick={() => editBill(bill)}>
                  <Pencil size={16} />
                  {t("Edit bill", "બિલ બદલો")} #{bill.no}
                </button>
              )}
              {owner && (
                <button
                  type="button"
                  className="danger-outline"
                  disabled={busy}
                  onClick={async () => {
                    const okCancel = window.confirm(
                      t(
                        `Cancel / delete Bill #${bill.no}? It will be hidden from all reports and logged in audit history.`,
                        `બિલ #${bill.no} રદ / ડિલીટ કરવું છે? તે બધા અહેવાલમાંથી છુપાઈ જશે.`,
                      ),
                    );
                    if (!okCancel) return;
                    const reason =
                      window.prompt(
                        t("Reason (optional)", "કારણ (મરજિયાત)"),
                        "",
                      ) || "";
                    try {
                      await api(`bills/${bill.no}/cancel`, { reason });
                      go("pos");
                    } catch {}
                  }}
                >
                  <Trash2 size={16} />
                  {t("Delete bill", "બિલ ડિલીટ કરો")} #{bill.no}
                </button>
              )}
              <button
                className="primary"
                disabled={busy}
                onClick={() => go("pos")}
              >
                <Plus size={17} />
                {t("New bill", "નવું બિલ")}
              </button>
            </div>
          )}
        </div>
        {!settings && (
          <div className="receipt-background">
            <Paper bill={paper} />
          </div>
        )}
      </div>
      {!settings && history.length > 0 && (
        <div className="panel stack" style={{ marginTop: 14 }}>
          <h3>
            {t("Edit history", "ફેરફારનો ઇતિહાસ")} ({history.length})
          </h3>
          {history.map((h) => {
            const oldSummary = h.oldItems
              .map(
                (i) =>
                  `${i.gu} ${i.qty / 1000}${i.unit === "bag" ? " bag" : " kg"} × ${money(i.rate)}`,
              )
              .join(", ");
            const newSummary = h.newItems
              .map(
                (i) =>
                  `${i.gu} ${i.qty / 1000}${i.unit === "bag" ? " bag" : " kg"} × ${money(i.rate)}`,
              )
              .join(", ");
            return (
              <div key={h.id} className="list stack" style={{ gap: 4 }}>
                <div className="row between">
                  <b>{h.editedBy}</b>
                  <small>{stamp(h.editedAt)}</small>
                </div>
                <small>
                  <b>{money(h.oldTotal)}</b> → <b>{money(h.newTotal)}</b>
                </small>
                {oldSummary !== newSummary && (
                  <small>
                    {t("Before", "પહેલાં")}: {oldSummary}
                    <br />
                    {t("After", "પછી")}: {newSummary}
                  </small>
                )}
                {(h.oldCash !== h.newCash ||
                  h.oldOnline !== h.newOnline ||
                  h.oldName !== h.newName) && (
                  <small>
                    {t("Payment", "ચુકવણી")}:{" "}
                    {money(h.oldCash)}/{money(h.oldOnline)}
                    {h.oldName ? ` (${h.oldName})` : ""} →{" "}
                    {money(h.newCash)}/{money(h.newOnline)}
                    {h.newName ? ` (${h.newName})` : ""}
                  </small>
                )}
              </div>
            );
          })}
        </div>
      )}
      {createPortal(
        <div
          className="print-only"
          style={{
            width:
              cfg.width === 384 ? "48mm" : cfg.width === 512 ? "64mm" : "72mm",
          }}
        >
          <Paper bill={paper} />
        </div>,
        document.body,
      )}
    </>
  );
}
