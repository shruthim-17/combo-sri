const puppeteer = require('puppeteer-core');
(async () => {
  const browser = await puppeteer.launch({
    headless: true,
    executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe',
    args: ['--disable-setuid-sandbox', '--no-sandbox'],
  });
  const page = await browser.newPage();
  await page.setUserAgent('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36');
  await page.goto('https://www.flipkart.com/search?q=phone', { waitUntil: 'networkidle2', timeout: 60000 });
  await page.waitForTimeout(5000);
  const html = await page.content();
  const idx = html.indexOf('class="_1AtVbE"');
  const snippet = html.slice(idx >= 0 ? idx : 0, 8000);
  console.log('SNIPPET:\n', snippet);
  const count = await page.evaluate(() => document.querySelectorAll('div._1AtVbE').length);
  console.log('count', count);
  const data = await page.evaluate(() => {
    const sel = document.querySelector('div._1AtVbE');
    if (!sel) return null;
    return {
      html: sel.outerHTML.slice(0, 2000),
      title: sel.querySelector('div._4rR01T')?.innerText || sel.querySelector('a._1fQZEK')?.innerText || null,
      price: sel.querySelector('div._30jeq3')?.innerText || sel.querySelector('div._11_VF_')?.innerText || null,
      rating: sel.querySelector('._3LWZlK')?.innerText || null,
      reviews: sel.querySelector('span._2_R_DZ')?.innerText || null,
    };
  });
  console.log('data', data);
  await browser.close();
})();
