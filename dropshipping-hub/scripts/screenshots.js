// Tager iPhone-skaermbilleder af appen og webshoppen til preview.
// Bruges kun til udvikling: node scripts/screenshots.js [baseUrl]
import puppeteer from "puppeteer";
import fs from "node:fs";

const BASE = process.argv[2] || "http://localhost:3459";
const OUT = "/tmp/screenshots";
fs.mkdirSync(OUT, { recursive: true });

const IPHONE = {
  viewport: { width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true },
  userAgent:
    "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1",
};

const browser = await puppeteer.launch({ args: ["--no-sandbox", "--disable-setuid-sandbox"] });
const page = await browser.newPage();
await page.setViewport(IPHONE.viewport);
await page.setUserAgent(IPHONE.userAgent);

async function shot(name) {
  await new Promise((r) => setTimeout(r, 700));
  await page.screenshot({ path: `${OUT}/${name}.png` });
  console.log(`✓ ${name}.png`);
}

// App: alle faner
await page.goto(`${BASE}/app/`, { waitUntil: "networkidle0" });
await shot("app-1-hjem");
for (const tab of ["chat", "agenter", "butik", "hjerne"]) {
  await page.click(`.tab[data-tab="${tab}"]`);
  await shot(`app-2-${tab}`);
}

// Webshop: forside + produktside
await page.goto(`${BASE}/shop`, { waitUntil: "networkidle0" });
await shot("shop-1-forside");
await page.goto(`${BASE}/shop#/produkt/1`, { waitUntil: "networkidle0" });
await page.evaluate(() => location.reload());
await page.waitForSelector(".pdp", { timeout: 5000 }).catch(() => {});
await shot("shop-2-produkt");

await browser.close();
