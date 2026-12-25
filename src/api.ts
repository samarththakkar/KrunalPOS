import { Capacitor } from "@capacitor/core";
export const APP_VERSION = "1.0.1";
export type UpdateInfo = {
  version: string;
  apkUrl: string;
  notes?: string;
};
export function isNewerVersion(remote: string, current: string) {
  const a = remote.split(".").map((n) => Number(n) || 0);
  const b = current.split(".").map((n) => Number(n) || 0);
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    const x = a[i] || 0;
    const y = b[i] || 0;
    if (x > y) return true;
    if (x < y) return false;
  }
  return false;
}
export async function checkAppUpdate(): Promise<UpdateInfo | null> {
  try {
    const r = await fetch((origin || "") + "/version.json?t=" + Date.now(), {
      cache: "no-store",
      signal: AbortSignal.timeout(8000),
    });
    if (!r.ok) return null;
    const data = (await r.json()) as UpdateInfo;
    if (data?.version && data?.apkUrl && isNewerVersion(data.version, APP_VERSION))
      return data;
    return null;
  } catch {
    return null;
  }
}
export const native = Capacitor.isNativePlatform();
export const isIOS =
  /iPad|iPhone|iPod/.test(navigator.userAgent) ||
  (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
export const origin = native
  ? (import.meta.env.VITE_API_ORIGIN || "").replace(/\/$/, "")
  : "";
const TOKEN_KEY = "ksa-token";
let token = native ? localStorage.getItem(TOKEN_KEY) || "" : "";
export function session(value: string) {
  token = value;
  if (native) {
    if (value) localStorage.setItem(TOKEN_KEY, value);
    else localStorage.removeItem(TOKEN_KEY);
  }
}
export async function api<T = any>(
  path: string,
  body?: unknown,
  method = body ? "POST" : "GET",
): Promise<T> {
  if (native && !/^https:\/\/[^/]+$/.test(origin)) throw Error("CONFIG");
  const r = await fetch(origin + "/api/" + path, {
    method,
    headers: {
      "Content-Type": "application/json",
      "X-KSA": native ? "native" : "web",
      ...(token ? { Authorization: "Bearer " + token } : {}),
    },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(path.startsWith("printer") ? 24000 : 15000),
  });
  if (!r.ok) {
    const msg = await r.json().catch(() => ({ error: "SERVER" }));
    if (msg.error === "SESSION") window.dispatchEvent(new Event("expired"));
    throw Error(msg.error);
  }
  return path.includes("&format=") ? ((await r.blob()) as T) : r.json();
}
export type Translate = (english: string, gujarati: string) => string;
export function errorText(e: unknown, t: Translate) {
  const m = e instanceof Error ? e.message : "";
  const message: Record<string, string> = {
    LOGIN: t(
      "Incorrect mobile number or password. Please try again.",
      "મોબાઇલ નંબર અથવા પાસવર્ડ ખોટો છે. ફરી પ્રયાસ કરો.",
    ),
    CONFIG: t(
      "Set the HTTPS shop address before building the phone app.",
      "એપ બનાવતાં પહેલાં દુકાનના સર્વરનું સરનામું સેટ કરો.",
    ),
    SESSION: t("Please sign in again.", "ફરી લૉગિન કરો."),
    STALE: t(
      "Product or price changed. Review the latest rates.",
      "વસ્તુ કે ભાવ બદલાયા છે. ફરી ભાવ તપાસો.",
    ),
    FORBIDDEN: t("Access denied.", "પરવાનગી નથી."),
    INVALID: t(
      "Check the entries and try again.",
      "વિગતો તપાસીને ફરી પ્રયાસ કરો.",
    ),
    PAYMENT: t(
      "Check the payer and payment total.",
      "ચૂકવનારનું નામ અને રકમ તપાસો.",
    ),
    AMOUNT: t("Invalid bill amount.", "બિલની રકમ તપાસો."),
    DUPLICATE: t(
      "That code or mobile number is already in use.",
      "કોડ કે મોબાઇલ નંબર પહેલેથી છે.",
    ),
    LIMIT: t(
      "Please wait a minute before retrying.",
      "એક મિનિટ પછી ફરી પ્રયાસ કરો.",
    ),
    SERVER: t(
      "The server could not complete this. Try again.",
      "સર્વરમાં સમસ્યા છે. ફરી પ્રયાસ કરો.",
    ),
    REUSED: t(
      "Conflicting bill reference. Check saved bills.",
      "બિલનો સંદર્ભ તપાસો.",
    ),
    QUANTITY: t("Check quantities.", "જથ્થો તપાસો."),
  };
  return (
    message[m] ||
    t(
      "Connection lost. Check the shop server and retry.",
      "કનેક્શન તૂટી ગયું. સર્વર તપાસીને ફરી પ્રયાસ કરો.",
    )
  );
}
export const dayLabel = (date: string) =>
  new Date(date).toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "Asia/Kolkata",
  });
const OP_ALPHABET = "0123456789abcdefghjkmnpqrstvwxyz";
export function opId() {
  const bytes = crypto.getRandomValues(new Uint8Array(10));
  return "op_" + [...bytes].map((b) => OP_ALPHABET[b & 31]).join("");
}
