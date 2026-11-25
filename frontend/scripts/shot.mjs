// Visual QA helper: node scripts/shot.mjs <path> [--w=1440] [--h=900] [--dark] [--user=employee|reviewer|admin] [--out=name] [--full] [--wait=800] [--click=selector] [--hover=selector]
import { chromium } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";

const args = process.argv.slice(2);
const target = (args.find((a) => !a.startsWith("--")) ?? "/dashboard").replace(/^[A-Za-z]:[^?]*?[\\/]Git(?=[\\/])/, "").replace(/\\/g, "/");
const opt = (k, d) => (args.find((a) => a.startsWith(`--${k}=`)) ?? `--${k}=${d}`).split("=").slice(1).join("=");
const w = +opt("w", 1440), h = +opt("h", 900);
const dark = args.includes("--dark");
const full = args.includes("--full");
const user = opt("user", "employee");
const wait = +opt("wait", 900);
const click = opt("click", "");
const hover = opt("hover", "");
const base = process.env.BASE_URL ?? "http://localhost:3000";
const api = process.env.API_URL ?? "http://localhost:8000/api/v1";
const emails = { employee: "priya.nair", reviewer: "rohan.iyer", admin: "ananya.rao" };
const outDir = process.env.SHOT_DIR ?? path.join(process.cwd(), ".shots");
fs.mkdirSync(outDir, { recursive: true });

const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: w, height: h }, colorScheme: dark ? "dark" : "light", deviceScaleFactor: 1 });
const page = await ctx.newPage();
const errors = [];
page.on("console", (m) => { if (m.type() === "error") errors.push(m.text().slice(0, 300)); });
page.on("pageerror", (e) => errors.push("PAGEERROR " + String(e).slice(0, 300)));

if (target !== "/login" && !target.startsWith("/login")) {
  const r = await fetch(`${api}/auth/login`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email: `${emails[user]}@northwind.example`, password: "Demo@12345" }) });
  const j = await r.json();
  await page.addInitScript(([t, u, d]) => {
    localStorage.setItem("iip-auth", JSON.stringify({ state: { token: t, user: u }, version: 0 }));
    if (d) localStorage.setItem("theme", "dark");
  }, [j.access_token, j.user, dark]);
} else if (dark) {
  await page.addInitScript(() => localStorage.setItem("theme", "dark"));
}
await page.goto(base + target, { waitUntil: "load", timeout: 60000 }).catch((e) => errors.push("GOTO " + e.message.slice(0, 200)));
await page.waitForTimeout(wait);
if (click) { await page.click(click).catch((e) => errors.push("CLICK " + e.message.slice(0, 120))); await page.waitForTimeout(600); }
if (hover) { await page.hover(hover).catch((e) => errors.push("HOVER " + e.message.slice(0, 120))); await page.waitForTimeout(600); }
const name = opt("out", target.replace(/[^a-z0-9]+/gi, "_").replace(/^_|_$/g, "") || "home") + `_${w}${dark ? "_dark" : ""}`;
const file = path.join(outDir, `${name}.png`);
if (args.includes("--text")) console.log("TEXT:", (await page.evaluate(() => document.body.innerText)).slice(0, 300).replace(/\s+/g, " "), "URL:", page.url());
await page.screenshot({ path: file, fullPage: full });
console.log(file);
const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
if (overflow > 1) console.log(`HORIZONTAL OVERFLOW: ${overflow}px`);
if (errors.length) console.log("CONSOLE ERRORS:\n" + errors.slice(0, 6).join("\n"));
await browser.close();
