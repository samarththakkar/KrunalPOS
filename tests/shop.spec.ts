import { test, expect } from "@playwright/test";
test("create staff, bill, recover payment, print, audit and export", async ({
  page: p,
  browser,
}, info) => {
  const errors: string[] = [];
  p.on("pageerror", (e) => errors.push(e.message));
  const btn = (name: string) => p.getByRole("button", { name, exact: true });
  const shoot = async (name: string) => {
    await p.screenshot({
      path: info.outputPath(name + ".png"),
      fullPage: true,
    });
  };
  const pass = "shop-test-001";
  await p.goto("/");
  await p.getByLabel("Owner name").fill("Samarth");
  await p.getByLabel("Mobile number").fill("9876543210");
  const pwInput = p.getByLabel("Password");
  await pwInput.fill(pass);
  await expect(pwInput).toHaveAttribute("type", "password");
  await p.getByRole("button", { name: "Show", exact: true }).click();
  await expect(pwInput).toHaveAttribute("type", "text");
  await p.getByRole("button", { name: "Hide", exact: true }).click();
  await expect(pwInput).toHaveAttribute("type", "password");
  await p.getByRole("checkbox").check();
  await btn("Create account").click();
  await expect(p.locator("nav.dk-bottom-nav button:visible")).toHaveCount(4);
  await p.getByRole("button", { name: "Menu" }).click();
  await p.getByRole("dialog", { name: "Menu" }).getByRole("button", { name: "Team" }).click();
  await btn("Add user").click();
  await p.getByLabel("Display name").fill("અમિત");
  await p.getByLabel("Mobile number").fill("9876543211");
  await p.getByLabel("Role").selectOption("cashier");
  await p.getByLabel("Password").fill(pass);
  await btn("Save").click();
  await expect(p.getByText("Account saved.")).toBeVisible();
  const owner = await browser.newPage({
    viewport: { width: 1260, height: 820 },
  });
  await owner.goto("http://127.0.0.1:4497/");
  await owner.getByLabel("Mobile number").fill("9876543210");
  await owner.getByLabel("Password").fill(pass);
  await owner.getByRole("button", { name: "Sign in" }).click();
  await expect(owner.locator(".dash-datebar")).toBeVisible();
  await p.getByRole("button", { name: "Menu" }).click();
  await p.getByRole("dialog", { name: "Menu" }).getByRole("button", { name: "Sign out" }).click();
  await expect(p.getByRole("dialog")).toBeVisible();
  await p.getByRole("dialog").getByRole("button", { name: "Sign out" }).click();
  await p.getByLabel("Mobile number").fill("9876543211");
  await p.getByLabel("Password").fill(pass);
  await btn("Sign in").click();
  await expect(btn("બિલિંગ")).toBeVisible();
  await expect(btn("English")).toHaveCount(0);
  await p.locator(".quick-card-wrap", { hasText: "001" }).first().locator("button.quick-edit").click();
  await p.getByLabel("જથ્થો").fill("2");
  await p.getByLabel("વેચાણ ભાવ").fill("1400");
  await p.getByRole("button", { name: /બિલમાં ઉમેરો/ }).click();
  await p.locator(".quick-card-wrap", { hasText: "002" }).first().locator("button.quick-edit").click();
  await p.getByRole("button", { name: /કિલો ·/ }).click();
  await p.getByLabel("જથ્થો").fill("5");
  await p.getByRole("button", { name: /બિલમાં ઉમેરો/ }).click();
  await expect(p.locator(".fab-checkout")).toContainText("₹2,990");
  await shoot("billing");
  await p.locator(".fab-checkout").click();
  await btn("મિશ્ર").click();
  await p.getByLabel("ઓનલાઇન (₹)").fill("500");
  await expect(p.getByLabel("રોકડ (₹)")).toHaveValue("2490");
  await p.getByLabel("રોકડ (₹)").fill("2000");
  await expect(p.getByLabel("ઓનલાઇન (₹)")).toHaveValue("990");
  const name = p.getByLabel("ચૂકવનારનું નામ (મરજિયાત)");
  await name.fill("Rameshbhai Patel");
  await name.press("Enter");
  await expect(name).toHaveValue("રમેશભાઈ પટેલ");
  await shoot("payment");
  await p.route(
    "**/api/bills",
    async (route) => {
      await route.fetch();
      await route.abort();
    },
    { times: 1 },
  );
  await p.getByRole("button", { name: /બિલ સાચવો/ }).click();
  await btn("ફરી પ્રયાસ કરો").click();
  await expect(p.locator(".receipt-background")).toContainText("રમેશભાઈ પટેલ");
  await shoot("receipt");
  await p.evaluate(() => {
    window.print = () => {
      document.title = "system dialog";
    };
  });
  await btn("બિલ પ્રિન્ટ કરો").click();
  await expect(p).toHaveTitle("system dialog");
  await btn("ફરી પ્રિન્ટ કરો").click();
  await btn("નકલ મોકલો").click();
  await expect(btn("ફરી પ્રિન્ટ કરો")).toBeVisible();
  await p.emulateMedia({ media: "print" });
  await expect(p.locator(".print-only")).toBeVisible();
  await expect(p.locator("#root")).toBeHidden();
  await p.emulateMedia({ media: "screen" });
  await btn("નવું બિલ").click();
  await expect(p.locator(".checkout-bar")).toHaveCount(0);
  await p.route("**/api/printer", async (r) => {
    await r.fulfill({ json: { host: "192.168.1.20" } });
  });
  let data = "";
  await p.route("**/api/printer/", async (r) => {
    data = r.request().postDataJSON().bits || "";
    await r.fulfill({ json: { status: data ? "UNCERTAIN" : "CONNECTED" } });
  });
  await btn("પ્રિન્ટર").click();
  await expect(p.locator("select")).toHaveCount(0);
  await expect(btn("પરીક્ષણ પ્રિન્ટ કરો")).toHaveCount(0);
  await btn("કનેક્શન તપાસો").click();
  await expect(p.getByRole("status")).toContainText("કનેક્શન થયું");
  await shoot("printer");
  await btn("બિલિંગ").click();
  await p.getByRole("button", { name: /છેલ્લું બિલ/ }).click();
  await btn("ફરી પ્રિન્ટ કરો").click();
  await btn("નકલ મોકલો").click();
  await expect(p.getByRole("status")).toContainText("ખાતરી નથી");
  expect(data.length).toBeGreaterThan(1000);
  const proof = await p.evaluate((encoded) => {
    const bytes = atob(encoded),
      c = document.createElement("canvas");
    c.width = 576;
    c.height = bytes.length / 72;
    const ctx = c.getContext("2d")!;
    ctx.fillStyle = "white";
    ctx.fillRect(0, 0, c.width, c.height);
    ctx.fillStyle = "black";
    for (let i = 0; i < bytes.length * 8; i++)
      if (bytes.charCodeAt(i >> 3) & (128 >> (i % 8)))
        ctx.fillRect(i % 576, Math.floor(i / 576), 1, 1);
    return c.toDataURL().split(",")[1];
  }, data);
  await (
    await import("node:fs/promises")
  ).writeFile(info.outputPath("raster.png"), Buffer.from(proof, "base64"));
  await btn("નવું બિલ").click();
  await p.getByRole("button", { name: /મકાઈ/ }).first().click();
  await p.locator(".fab-checkout").click();
  await expect(p.getByLabel("ચૂકવનારનું નામ (મરજિયાત)")).toHaveCount(0);
  await btn("ઓનલાઇન").click();
  await expect(p.getByRole("button", { name: /બિલ સાચવો/ })).toBeEnabled();
  await btn("રોકડ").click();
  await owner.reload();
  await expect(owner.locator(".hero strong")).toHaveText("₹2,990");
  await owner.screenshot({
    path: info.outputPath("overview.png"),
    fullPage: true,
  });
  await owner.getByRole("button", { name: "Reports" }).click();
  await expect(owner.getByRole("button", { name: "PDF" })).toBeVisible();
  await expect(owner.getByText("Product filter")).toBeVisible();
  await expect(owner.getByRole("button", { name: "All products" })).toBeVisible();
  const download = owner.waitForEvent("download");
  await owner.getByRole("button", { name: "Excel" }).click();
  expect((await download).suggestedFilename()).toContain("xlsx");
  await owner.close();
  expect(errors).toEqual([]);
});
