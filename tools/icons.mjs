import { chromium } from "playwright";
import fs from "node:fs";
const browser = await chromium.launch();
const page = await browser.newPage();
const icon = fs.readFileSync("public/logo.svg", "utf8");
async function render(path, size, percent = 100, height = size) {
  await page.setViewportSize({ width: size, height });
  await page.setContent(
    "<style>body{background:#14284b;margin:0;display:grid;height:100vh;place-items:center}svg{width:" +
      percent +
      "vmin}</style>" +
      icon,
  );
  await page.screenshot({ path });
}
try {
  await render("public/icon-192.png", 192);
  await render("public/icon-512.png", 512);
  const ios = "ios/App/App/Assets.xcassets/";
  await render(ios + "AppIcon.appiconset/AppIcon-512@2x.png", 1024);
  for (const suffix of ["", "-1", "-2"])
    await render(
      ios + "Splash.imageset/splash-2732x2732" + suffix + ".png",
      2732,
      18,
    );
  const dir = "android/app/src/main/res/";
  for (const [dpi, n] of Object.entries({
    mdpi: 1,
    hdpi: 1.5,
    xhdpi: 2,
    xxhdpi: 3,
    xxxhdpi: 4,
  })) {
    const base = dir + "mipmap-" + dpi + "/";
    for (const suffix of ["", "_round"])
      await render(base + "ic_launcher" + suffix + ".png", 48 * n);
    await render(base + "ic_launcher_foreground.png", 108 * n, 65);
    await render(
      dir + "drawable-port-" + dpi + "/splash.png",
      320 * n,
      24,
      540 * n,
    );
    await render(
      dir + "drawable-land-" + dpi + "/splash.png",
      540 * n,
      24,
      320 * n,
    );
  }
  await render(dir + "drawable/splash.png", 720, 22);
} finally {
  await browser.close();
}
