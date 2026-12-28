import assert from "node:assert/strict";
import puppeteer from "puppeteer-core";
import { createArcadeServer } from "../server/index.mjs";

const CHROME = process.env.CHROME_PATH || "/usr/bin/google-chrome";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function clickSel(page, sel) {
  await page.bringToFront();
  await page.waitForSelector(sel, { timeout: 6000 });
  await page.evaluate((s) => {
    const el = document.querySelector(s);
    if (!el) throw new Error("Missing element: " + s);
    el.click();
  }, sel);
}

async function run() {
  const arcade = createArcadeServer({ port: 0, host: "127.0.0.1" });
  const info = await arcade.start();
  const baseUrl = `http://127.0.0.1:${info.port}`;
  const errors = [];

  const browser = await puppeteer.launch({
    executablePath: CHROME,
    headless: true,
    args: ["--no-sandbox", "--disable-setuid-sandbox", "--disable-dev-shm-usage", "--disable-gpu", "--mute-audio", "--disable-background-timer-throttling", "--disable-renderer-backgrounding"],
  });

  try {
    // 1. Open TV in 1-Click Solo Bot Preview mode (?demo=1)
    const tv = await browser.newPage();
    await tv.setViewport({ width: 1280, height: 800 });
    tv.on("pageerror", (e) => errors.push(`TV pageerror: ${e.message}`));
    tv.on("console", (m) => { if (m.type() === "error") errors.push(`TV console: ${m.text()}`); });

    await tv.goto(`${baseUrl}/?demo=1`, { waitUntil: "domcontentloaded" });
    await tv.waitForSelector(".room-code-big", { timeout: 6000 });
    const roomCode = await tv.evaluate(() => document.querySelector(".room-code-big")?.textContent?.trim() || "");
    assert.match(roomCode, /^\d{4}$/, "TV lobby should show 4-digit room code");

    const qrCount = await tv.evaluate(() => document.querySelectorAll(".qr-box svg").length);
    assert.equal(qrCount, 1, "TV lobby should render a QR code SVG");

    // 2. Open Phone Controller tab and claim seat 0 (Maya)
    const phone = await browser.newPage();
    await phone.setViewport({ width: 390, height: 800 });
    phone.on("pageerror", (e) => errors.push(`Phone pageerror: ${e.message}`));
    phone.on("console", (m) => { if (m.type() === "error") errors.push(`Phone console: ${m.text()}`); });

    await phone.goto(`${baseUrl}/?room=${roomCode}`, { waitUntil: "domcontentloaded" });
    await clickSel(phone, '[data-action="claim-seat"][data-val="0"]');
    await sleep(700);

    // 3. Start Friendship Court on TV
    await clickSel(tv, '[data-action="start-match"]:not([disabled])');
    await clickSel(tv, '[data-action="advance"]');

    // 4. Vote on Phone, bots vote automatically, verify Reveal on TV
    await clickSel(phone, '[data-action="phone-input"][data-type="vote"]');
    await tv.bringToFront();
    await tv.waitForFunction(
      () => document.querySelector(".stage-headline")?.textContent?.includes("The Room Picked"),
      { timeout: 8000 }
    );

    // 5. Return to home, switch to Imposter Check, start & answer on Phone
    await clickSel(tv, '[data-action="home"]');
    await clickSel(tv, '[data-action="pick-mode"][data-val="imposter"]');
    await clickSel(tv, '[data-action="solo-demo"]');
    await tv.waitForSelector(".room-code-big", { timeout: 6000 });
    const roomCode2 = await tv.evaluate(() => document.querySelector(".room-code-big")?.textContent?.trim() || "");

    await phone.bringToFront();
    await phone.goto(`${baseUrl}/?room=${roomCode2}`, { waitUntil: "domcontentloaded" });
    await clickSel(phone, '[data-action="claim-seat"][data-val="0"]');
    await sleep(700);

    await clickSel(tv, '[data-action="start-match"]:not([disabled])');
    await clickSel(tv, '[data-action="advance"]');
    await sleep(900);

    await phone.bringToFront();
    const answered = await phone.evaluate(() => {
      const btn = document.querySelector('[data-action="phone-input"][data-type="answer"]');
      if (btn) { btn.click(); return true; }
      const inp = document.querySelector("#word-answer-input");
      const sub = document.querySelector('[data-action="submit-word-answer"]');
      if (inp && sub) { inp.value = "Waffles"; sub.click(); return true; }
      return false;
    });
    assert.equal(answered, true, "Phone should answer Imposter prompt");

    await tv.bringToFront();
    await tv.waitForFunction(
      () => document.querySelector(".stage-headline")?.textContent?.includes("Spot the Imposter"),
      { timeout: 8000 }
    );

    assert.equal(errors.length, 0, `Unexpected browser errors: ${errors.join("; ")}`);
    console.log("✅ Browser E2E passed: TV + Phone + Solo Bot Preview + Friendship Court + Imposter Check (0 console/page errors).");
  } finally {
    await browser.close();
    await arcade.stop();
  }
}

run().catch((err) => {
  console.error("❌ Browser E2E failed:", err);
  process.exit(1);
});
