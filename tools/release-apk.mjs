import fs from "node:fs";
import path from "node:path";
import { execSync } from "node:child_process";

const ROOT = process.cwd();
const GRADLE = path.join(ROOT, "android/app/build.gradle");
const API_TS = path.join(ROOT, "src/api.ts");
const VERSION_JSON = path.join(ROOT, "public/version.json");
const RELEASE_APK = path.join(ROOT, "android/app/release/app-release.apk");
const METADATA = path.join(ROOT, "android/app/release/output-metadata.json");
const PUBLIC_APK = path.join(ROOT, "public/KrunalPOS.apk");
const APK_URL = "https://krunalpos-s8ug.onrender.com/KrunalPOS.apk";

const cmd = process.argv[2];
const arg = process.argv[3];

function fail(msg) {
  console.error("ERROR:", msg);
  process.exit(1);
}

function nextPatch(version) {
  const parts = version.split(".").map((n) => Number(n));
  if (parts.length !== 3 || parts.some((n) => !Number.isInteger(n) || n < 0)) {
    fail(`Invalid semver version "${version}". Pass one explicitly, e.g. 1.0.2`);
  }
  parts[2] += 1;
  return parts.join(".");
}

if (cmd === "bump") {
  let gradle = fs.readFileSync(GRADLE, "utf8");
  const codeMatch = gradle.match(/versionCode\s+(\d+)/);
  const nameMatch = gradle.match(/versionName\s+"([^"]+)"/);
  if (!codeMatch || !nameMatch) {
    fail("Could not find versionCode/versionName in android/app/build.gradle");
  }
  const oldCode = Number(codeMatch[1]);
  const oldName = nameMatch[1];
  const newCode = oldCode + 1;
  const newName = arg && /^\d+\.\d+\.\d+$/.test(arg) ? arg : nextPatch(oldName);

  gradle = gradle
    .replace(/versionCode\s+\d+/, `versionCode ${newCode}`)
    .replace(/versionName\s+"[^"]+"/, `versionName "${newName}"`);
  fs.writeFileSync(GRADLE, gradle);

  let apiTs = fs.readFileSync(API_TS, "utf8");
  if (!/export const APP_VERSION = "[^"]+";/.test(apiTs)) {
    fail("Could not find APP_VERSION in src/api.ts");
  }
  apiTs = apiTs.replace(
    /export const APP_VERSION = "[^"]+";/,
    `export const APP_VERSION = "${newName}";`,
  );
  fs.writeFileSync(API_TS, apiTs);

  console.log(`Bumped version: ${oldName} (${oldCode}) -> ${newName} (${newCode})`);
  console.log("Syncing Capacitor native projects...");
  execSync("VITE_API_ORIGIN=https://krunalpos-s8ug.onrender.com npm run native", {
    stdio: "inherit",
  });
  console.log("");
  console.log(`Ready! Now build the signed APK in Android Studio:`);
  console.log(`  1. Build -> Generate Signed App Bundle / APK -> APK (release)`);
  console.log(`  2. Run: npm run publish-apk`);
} else if (cmd === "publish") {
  if (!fs.existsSync(RELEASE_APK) || !fs.existsSync(METADATA)) {
    fail("Missing android/app/release/app-release.apk or output-metadata.json. Build the signed APK in Android Studio first.");
  }
  const meta = JSON.parse(fs.readFileSync(METADATA, "utf8"));
  const el = meta?.elements?.[0];
  if (!el?.versionName) {
    fail("Could not read versionName from output-metadata.json");
  }
  const builtVersion = el.versionName;
  const builtCode = el.versionCode;

  const apiTs = fs.readFileSync(API_TS, "utf8");
  const appMatch = apiTs.match(/export const APP_VERSION = "([^"]+)";/);
  if (appMatch && appMatch[1] !== builtVersion) {
    fail(
      `Version mismatch! src/api.ts has APP_VERSION="${appMatch[1]}", but built APK is "${builtVersion}". Run "npm run bump" and rebuild in Android Studio first.`,
    );
  }

  fs.copyFileSync(RELEASE_APK, PUBLIC_APK);

  const notes = arg || `Release v${builtVersion}`;
  fs.writeFileSync(
    VERSION_JSON,
    JSON.stringify({ version: builtVersion, apkUrl: APK_URL, notes }, null, 2) + "\n",
  );

  const sizeMb = (fs.statSync(PUBLIC_APK).size / (1024 * 1024)).toFixed(1);
  console.log(`Copied APK (${sizeMb} MB) v${builtVersion} (code ${builtCode}) -> public/KrunalPOS.apk`);
  console.log(`Updated public/version.json -> "${builtVersion}"`);

  execSync(
    `git add public/KrunalPOS.apk public/version.json src/api.ts android/app/build.gradle && git commit -m "Release Android APK v${builtVersion} (code ${builtCode})" && git push origin main`,
    { stdio: "inherit" },
  );
  console.log("");
  console.log(`Done! Render will deploy v${builtVersion} shortly.`);
} else {
  console.log("Usage:");
  console.log("  npm run bump [x.y.z]       Bump version in src/api.ts & build.gradle and sync Capacitor");
  console.log("  npm run publish-apk [note] Copy built release APK, sync version.json from metadata, commit & push");
  process.exit(1);
}
