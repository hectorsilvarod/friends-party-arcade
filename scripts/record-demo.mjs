import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import puppeteer from "puppeteer-core";
import { createArcadeServer } from "../server/index.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "..");
const CHROME = process.env.CHROME_PATH || "/usr/bin/google-chrome";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function clickSel(page, sel) {
  await page.bringToFront();
  await page.waitForSelector(sel, { timeout: 6000 });
  await page.evaluate((s) => document.querySelector(s)?.click(), sel);
}

async function run() {
  const tmpDir = path.join(rootDir, "tmp", "demo-frames");
  fs.rmSync(tmpDir, { recursive: true, force: true });
  fs.mkdirSync(tmpDir, { recursive: true });

  const arcade = createArcadeServer({ port: 0, host: "127.0.0.1" });
  const info = await arcade.start();
  const baseUrl = `http://127.0.0.1:${info.port}`;

  const browser = await puppeteer.launch({
    executablePath: CHROME,
    headless: true,
    args: ["--no-sandbox", "--disable-setuid-sandbox", "--disable-dev-shm-usage", "--disable-gpu", "--mute-audio", "--disable-background-timer-throttling", "--disable-renderer-backgrounding"],
  });

  try {
    const tv = await browser.newPage();
    await tv.setViewport({ width: 960, height: 640, deviceScaleFactor: 1 });

    const phone = await browser.newPage();
    await phone.setViewport({ width: 340, height: 640, deviceScaleFactor: 1 });

    let frameIdx = 0;
    const snap = async (holdFrames = 2) => {
      const tvPath = path.join(tmpDir, `tv_${frameIdx}.png`);
      const phPath = path.join(tmpDir, `ph_${frameIdx}.png`);
      await tv.bringToFront();
      await tv.screenshot({ path: tvPath });
      await phone.bringToFront();
      await phone.screenshot({ path: phPath });
      for (let h = 0; h < holdFrames; h++) {
        const out = path.join(tmpDir, `frame_${String(frameIdx).padStart(3, "0")}.png`);
        execFileSync("ffmpeg", [
          "-y", "-loglevel", "error",
          "-i", tvPath, "-i", phPath,
          "-filter_complex", "[0:v]pad=iw+12:ih:0:0:color=#0b0820[l];[l][1:v]hstack=inputs=2",
          out,
        ]);
        frameIdx++;
      }
    };

    // Scene 1: TV Home + Phone Join screen
    await tv.goto(baseUrl, { waitUntil: "domcontentloaded" });
    await tv.waitForSelector('[data-action="solo-demo"]');
    await phone.goto(baseUrl, { waitUntil: "domcontentloaded" });
    await clickSel(phone, '[data-action="join-phone-form"]');
    await sleep(300);
    await snap(3);

    // Scene 2: 1-Click Solo Bot Preview Lobby (QR code on TV + Pick Seat on Phone)
    await clickSel(tv, '[data-action="solo-demo"]');
    await tv.waitForSelector(".room-code-big");
    const roomCode = await tv.evaluate(() => document.querySelector(".room-code-big")?.textContent?.trim() || "");
    await phone.bringToFront();
    await phone.goto(`${baseUrl}/?room=${roomCode}`, { waitUntil: "domcontentloaded" });
    await phone.waitForSelector('[data-action="claim-seat"][data-val="0"]');
    await sleep(350);
    await snap(4);

    // Claim seat Maya on Phone
    await clickSel(phone, '[data-action="claim-seat"][data-val="0"]');
    await sleep(750);
    await snap(3);

    // Scene 3: Start Friendship Court -> Active Voting on Phone
    await clickSel(tv, '[data-action="start-match"]:not([disabled])');
    await tv.waitForSelector('[data-action="advance"]');
    await sleep(350);
    await snap(3);

    await clickSel(tv, '[data-action="advance"]');
    await phone.bringToFront();
    await phone.waitForSelector('[data-action="phone-input"][data-type="vote"]');
    await sleep(400);
    await snap(4);

    // Vote on Phone -> TV reveals room pick + clown hat!
    await clickSel(phone, '[data-action="phone-input"][data-type="vote"]');
    await tv.bringToFront();
    await tv.waitForFunction(() => document.querySelector(".stage-headline")?.textContent?.includes("The Room Picked"));
    await sleep(500);
    await snap(5);

    // Save a crisp still screenshot for inspection
    fs.copyFileSync(
      path.join(tmpDir, `frame_${String(frameIdx - 1).padStart(3, "0")}.png`),
      path.join(rootDir, "tmp", "demo-still.png")
    );

    const palettePath = path.join(tmpDir, "palette.png");
    const gifPath = path.join(rootDir, "assets", "demo.gif");
    const pattern = path.join(tmpDir, "frame_%03d.png");

    execFileSync("ffmpeg", [
      "-y", "-loglevel", "error",
      "-framerate", "2", "-i", pattern,
      "-vf", "scale=960:-1:flags=lanczos,palettegen=max_colors=128:stats_mode=diff",
      palettePath,
    ]);
    execFileSync("ffmpeg", [
      "-y", "-loglevel", "error",
      "-framerate", "2", "-i", pattern, "-i", palettePath,
      "-lavfi", "scale=960:-1:flags=lanczos[x];[x][1:v]paletteuse=dither=bayer:bayer_scale=3",
      "-loop", "0",
      gifPath,
    ]);

    const stats = fs.statSync(gifPath);
    console.log(`✅ Recorded assets/demo.gif (${(stats.size / 1024).toFixed(1)} KB, ${frameIdx} frames)`);
  } finally {
    await browser.close();
    await arcade.stop();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

run().catch((err) => {
  console.error("❌ Demo recording failed:", err);
  process.exit(1);
});
