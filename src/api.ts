import { Capacitor } from "@capacitor/core";
export const native = Capacitor.isNativePlatform();
export const origin = native
  ? (import.meta.env.VITE_API_ORIGIN || "").replace(/\/$/, "")
  : "";
let token = "";
export function session(value: string) {
  token = value;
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
      "Check your username and password.",
      "વપરાશકર્તાનું નામ અને પાસવર્ડ તપાસો.",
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
      "That code or username is already in use.",
      "કોડ કે વપરાશકર્તાનું નામ પહેલેથી છે.",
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
export function uuid() {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 15) | 64;
  bytes[8] = (bytes[8] & 63) | 128;
  return [...bytes]
    .map(
      (b, i) =>
        ([4, 6, 8, 10].includes(i) ? "-" : "") +
        b.toString(16).padStart(2, "0"),
    )
    .join("");
}
