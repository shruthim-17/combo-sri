const { scrapeCroma } = require('./server.js');
// server.js doesn't export scrapeCroma. Let me write a direct Puppeteer test.
const puppeteer = require("puppeteer-core");
const fs = require("fs");

const CHROME_PATHS = [
  process.env.CHROME_PATH,
  "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
  "C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe",
].filter(Boolean);

function findChromeExecutable() {
  for (const chromePath of CHROME_PATHS) {
    if (fs.existsSync(chromePath)) return chromePath;
  }
  throw new Error("Chrome not found.");
}

async function run() {
  try {
    console.log("Finding Chrome...");
    const path = findChromeExecutable();
    console.log("Chrome found at", path);
    console.log("Launching browser...");
    const browser = await puppeteer.launch({
      headless: true,
      executablePath: path,
      args: ["--no-sandbox", "--disable-setuid-sandbox", "--disable-dev-shm-usage"],
    });
    console.log("Browser launched.");
    await browser.close();
    console.log("Done.");
  } catch(e) {
    console.error(e);
  }
}

run();
