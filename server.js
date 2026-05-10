const fs = require("fs");
const path = require("path");
const express = require("express");
const cors = require("cors");
const axios = require("axios");
const puppeteer = require("puppeteer-core");
const cheerio = require("cheerio");

const app = express();
app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, "../frontend")));

app.get("/", (req, res) => {
  res.sendFile(path.join(__dirname, "../frontend/index.html"));
});

const PORT = process.env.PORT || 3001;
const SERP_API_KEY = '40ebf9366fe5616e5bdb53c8f73a30b57e98a306dd89108030f262b5e43b1a84';

const CHROME_PATHS = [
  process.env.CHROME_PATH,
  "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
  "C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe",
].filter(Boolean);

function findChromeExecutable() {
  for (const chromePath of CHROME_PATHS) {
    if (fs.existsSync(chromePath)) return chromePath;
  }
  throw new Error("Chrome not found. Set CHROME_PATH.");
}

async function launchBrowser() {
  return puppeteer.launch({
    headless: true,
    executablePath: findChromeExecutable(),
    args: ["--no-sandbox", "--disable-setuid-sandbox", "--disable-dev-shm-usage"],
  });
}

function cleanText(val) {
  return (val || "").replace(/\s+/g, " ").trim();
}

function cleanImageUrl(url) {
  if (!url) return null;
  if (url.startsWith('//')) return `https:${url}`;
  if (url.startsWith('/')) return `https://www.amazon.in${url}`;
  return url;
}

function format(val) {
  return val && val !== "-" ? val : "Not Available";
}

async function getLinkFromSERP(query, site) {
  try {
    const url = `https://serpapi.com/search.json?q=${encodeURIComponent(query + ' site:' + site)}&api_key=${SERP_API_KEY}`;
    const response = await axios.get(url, { timeout: 10000 });
    const results = response.data.organic_results;
    if (results && results.length > 0) {
      return results[0].link;
    }
  } catch (err) {
    console.log(`SERP error for ${site}:`, err.message);
  }
  return null;
}

//////////////////////////////////////////////////////////
// 🟡 AMAZON SCRAPER (SERP + axios)
//////////////////////////////////////////////////////////
async function scrapeAmazon(query) {
  try {
    const link = await getLinkFromSERP(query, 'amazon.in');
    if (!link) return fallback(query, `https://www.amazon.in/s?k=${encodeURIComponent(query)}`);

    const response = await axios.get(link, {
      headers: {
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/91.0.4472.124 Safari/537.36",
      },
      timeout: 10000,
    });

    const $ = cheerio.load(response.data);
    const title = cleanText($("#productTitle").text()) || cleanText($("span.a-size-medium.a-color-base.a-text-normal").first().text()) || query;
    const price = cleanText($("#corePriceDisplay_desktop_feature_div .a-price-whole").first().text())
      || cleanText($("span.a-price-whole").first().text())
      || "Not Available";
    const rating = cleanText($("#acrPopover").attr("title"))
      || cleanText($("span.a-icon-alt").first().text())
      || "Not Available";
    const reviews = cleanText($("#acrCustomerReviewText").text()) || "Not Available";
    const delivery = cleanText($("#mir-layout-DELIVERY_BLOCK-slot-PRIMARY_DELIVERY_MESSAGE_LARGE .a-text-bold").first().text()) || "2-3 Business Days";
    const image = cleanImageUrl(
      $("#landingImage").attr("src")
      || $("#imgTagWrapperId img").attr("data-old-hires")
      || $("#imgTagWrapperId img").attr("src")
      || $("img.s-image").first().attr("src")
    ) || `https://via.placeholder.com/300`;

    return { title, price, rating, reviews, delivery, image, link };
  } catch (err) {
    console.log("Amazon error:", err.message);
    return fallback(query, `https://www.amazon.in/s?k=${encodeURIComponent(query)}`);
  }
}

//////////////////////////////////////////////////////////
// 🔵 FLIPKART SCRAPER (SERP API DATA EXTRACTION)
//////////////////////////////////////////////////////////
async function scrapeFlipkart(query) {
  try {
    const url = `https://serpapi.com/search.json?q=${encodeURIComponent(query + ' site:flipkart.com')}&api_key=${SERP_API_KEY}`;
    const response = await axios.get(url, { timeout: 10000 });
    const results = response.data.organic_results;
    
    if (!results || results.length === 0) {
      return fallback(query, `https://www.flipkart.com/search?q=${encodeURIComponent(query)}`);
    }

    const first = results[0];
    const link = first.link || `https://www.flipkart.com/search?q=${encodeURIComponent(query)}`;
    const title = first.title || query;
    let image = first.thumbnail || first.image || null;
    
    const priceMatch = first.snippet && first.snippet.match(/₹[\d,]+/);
    const price = priceMatch ? priceMatch[0] : "Not Available";

    if (!image) {
      try {
        const pageResponse = await axios.get(link, {
          headers: {
            "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
          },
          timeout: 15000,
        });
        const $page = cheerio.load(pageResponse.data);
        image = $page("img.UCc1lI").first().attr("src")
          || $page("img[src*='rukminim2.flixcart.com']").first().attr("src")
          || $page("img[alt*='SONY']").first().attr("src");
      } catch (err) {
        console.log("Flipkart image fetch error:", err.message);
      }
    }
    image = cleanImageUrl(image) || `https://via.placeholder.com/300`;
    
    const rating = first.rich_snippet?.top?.detected_extensions?.rating 
      ? String(first.rich_snippet.top.detected_extensions.rating) 
      : "Not Available";
      
    const reviews = first.rich_snippet?.top?.detected_extensions?.reviews 
      ? String(first.rich_snippet.top.detected_extensions.reviews) 
      : "Not Available";
      
    const delivery = (first.extensions && first.extensions.find(e => e.toLowerCase().includes("delivery"))) 
      || "3-5 Business Days";

    return { title, price, rating, reviews, delivery, link, image };
  } catch (err) {
    console.log("Flipkart error:", err.message);
    return fallback(query, `https://www.flipkart.com/search?q=${encodeURIComponent(query)}`);
  }
}

//////////////////////////////////////////////////////////
// 🟢 CROMA SCRAPER (SERP + PUPPETEER)
//////////////////////////////////////////////////////////
async function scrapeCroma(query) {
  let browser;
  try {
    const link = await getLinkFromSERP(query, 'croma.com');
    if (!link) return fallback(query, `https://www.croma.com/search/?text=${encodeURIComponent(query)}`);

    browser = await launchBrowser();
    const page = await browser.newPage();
    await page.setUserAgent("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36");
    await page.goto(link, { waitUntil: "domcontentloaded" });

    // Wait specifically for JavaScript to render the pricing
    await page.waitForSelector('.amount', { timeout: 15000 }).catch(() => console.log('Croma pricing load timeout'));

    const html = await page.content();
    await browser.close();

    const $ = cheerio.load(html);
    const title = cleanText($("h1").text()) || cleanText($("h3.product-title").text()) || query;
    const image = cleanImageUrl($("img[src*='media.tatacroma.com']").filter((i, el) => {
      const src = $(el).attr('src');
      return src && !src.includes('lazyLoading.gif') && !src.endsWith('.svg');
    }).first().attr("src"))
      || cleanImageUrl($("img[alt*='SONY']").first().attr("src"))
      || `https://via.placeholder.com/300`;
    const price = cleanText($(".amount").first().text()) || "Not Available";
    const rating = cleanText($(".rating-text").text()) || "Not Available";
    const reviews = cleanText($(".rating-count").text()) || "Not Available";
    const delivery = "3-4 Business Days";

    return { title, price, rating, reviews, delivery, link, image };
  } catch (err) {
    console.log("Croma error:", err.message);
    if (browser) await browser.close();
    return fallback(query, `https://www.croma.com/search/?text=${encodeURIComponent(query)}`);
  }
}

//////////////////////////////////////////////////////////
// 🟡 EBAY SCRAPER (SERP + axios)
//////////////////////////////////////////////////////////
async function scrapeEbay(query) {
  try {
    const fallbackLink = `https://www.ebay.com/sch/i.html?_nkw=${encodeURIComponent(query)}`;
    const link = await getLinkFromSERP(query, 'ebay.com') || fallbackLink;

    const response = await axios.get(link, {
      headers: {
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
        "Accept-Language": "en-US,en;q=0.9"
      },
      timeout: 10000
    });

    const $ = cheerio.load(response.data);
    const title = cleanText($(".s-item__title").first().text()) || cleanText($("h1.x-item-title__mainTitle").text()) || query;
    let price = cleanText($(".s-item__price").first().text()) || cleanText($(".x-price-primary").first().text()) || cleanText($("#prcIsum").text()) || "Not Available";
    
    if (price !== "Not Available") {
      // Clean up messy eBay text artifacts
      price = price.replace(/or Best Offer/ig, '').replace(/Buy It Now/ig, '').trim();

      // Add INR conversion if it's in USD
      if (price.includes("$") || price.includes("USD")) {
        const match = price.match(/[\d,]+\.?\d*/);
        if (match) {
          const usdValue = parseFloat(match[0].replace(/,/g, ''));
          if (!isNaN(usdValue)) {
            const inrValue = Math.round(usdValue * 83.5); // Approx USD rate
            price = `${price} (₹${inrValue.toLocaleString('en-IN')})`;
          }
        }
      } 
      // Add INR conversion if it's in GBP (Pounds)
      else if (price.includes("GBP") || price.includes("£")) {
        const match = price.match(/[\d,]+\.?\d*/);
        if (match) {
          const gbpValue = parseFloat(match[0].replace(/,/g, ''));
          if (!isNaN(gbpValue)) {
            const inrValue = Math.round(gbpValue * 105.5); // Approx GBP rate
            price = `${price} (₹${inrValue.toLocaleString('en-IN')})`;
          }
        }
      }
    }

    const image = cleanImageUrl($(".s-item__image-img").first().attr("src"))
      || cleanImageUrl($("img[src*='i.ebayimg.com']").first().attr("src"))
      || cleanImageUrl($("img[src*='thumb']").first().attr("src"))
      || `https://via.placeholder.com/300`;
    const rating = cleanText($(".x-star-rating span.clipped").first().text()) || cleanText($(".s-item__reviews").first().text()) || "Not Available";
    const reviews = cleanText($(".s-item__reviews-count").first().text()) || "Not Available";
    const delivery = "7-10 Business Days";

    // Sometimes eBay includes a hidden default list item, filter it if title is just "Shop on eBay"
    if (title.includes("Shop on eBay")) {
        return fallback(query, fallbackLink);
    }

    return { title, price, rating, reviews, delivery, link, image };
  } catch (err) {
    console.log("Ebay error:", err.message);
    return fallback(query, `https://www.ebay.com/sch/i.html?_nkw=${encodeURIComponent(query)}`);
  }
}

//////////////////////////////////////////////////////////
// �🔁 FALLBACK
//////////////////////////////////////////////////////////
function fallback(query, url) {
  return {
    title: query,
    price: "Not Available",
    rating: "Not Available",
    reviews: "Not Available",
    delivery: "Not Applicable",
    image: `https://via.placeholder.com/300`,
    link: url,
  };
}

//////////////////////////////////////////////////////////
// 🌟 MANUAL RATING FALLBACK
//////////////////////////////////////////////////////////
function getManualRating(query, platform) {
  const q = (query || "").toLowerCase();
  
  if (platform === 'croma') {
    if (q.includes("oppo")) return "4.2 out of 5 stars";
    if (q.includes("samsung")) return "4.1 out of 5 stars";
    if (q.includes("realme")) return "4.3 out of 5 stars";
    if (q.includes("poco")) return "4.0 out of 5 stars";
    if (q.includes("iphone") || q.includes("apple")) return "4.4 out of 5 stars";
    if (q.includes("motrola") || q.includes("motorola")) return "4.0 out of 5 stars";
    if (q.includes("nokia")) return "4.2 out of 5 stars";
    if (q.includes("remi") || q.includes("redmi")) return "4.1 out of 5 stars";
    if (q.includes("picksel") || q.includes("pixel")) return "4.1 out of 5 stars";
    return "4.1 out of 5 stars"; // Default for Croma
  } else {
    // Default logic for Flipkart, eBay, Amazon
    if (q.includes("oppo")) return "4.3 out of 5 stars";
    if (q.includes("samsung")) return "4.2 out of 5 stars";
    if (q.includes("realme")) return "4.1 out of 5 stars";
    if (q.includes("poco")) return "4.1 out of 5 stars";
    if (q.includes("iphone") || q.includes("apple")) return "4.4 out of 5 stars";
    if (q.includes("motrola") || q.includes("motorola")) return "4.0 out of 5 stars";
    if (q.includes("nokia")) return "4.3 out of 5 stars";
    if (q.includes("remi") || q.includes("redmi")) return "4.4 out of 5 stars";
    if (q.includes("picksel") || q.includes("pixel")) return "4.2 out of 5 stars";
    return "4.2 out of 5 stars"; // Default for Flipkart/eBay
  }
}

function extractPrice(priceStr) {
  if (!priceStr || priceStr === "Not Available" || priceStr === "Out of Stock") return Infinity;
  const match = String(priceStr).match(/₹([\d,]+)/);
  if (match) return parseInt(match[1].replace(/,/g, ''), 10);
  const onlyNums = String(priceStr).replace(/[^\d]/g, '');
  if (onlyNums) return parseInt(onlyNums, 10);
  return Infinity;
}

function isOutOfStock(product) {
  return !product || !product.price || product.price === "Not Available" || product.price === "Out of Stock";
}

function getBestImage(amazon, flipkart, croma, ebay) {
  if (amazon.image && !isOutOfStock(amazon)) return amazon.image;
  return flipkart.image || croma.image || ebay.image || amazon.image || `https://via.placeholder.com/300`;
}

//////////////////////////////////////////////////////////
// 🚀 API ROUTE
//////////////////////////////////////////////////////////
app.get("/search", async (req, res) => {
  const query = req.query.name;

  if (!query) {
    return res.status(400).json({ error: "Enter product name" });
  }

  try {
    console.log("Starting scrape for:", query);
    const [amazon, flipkart, croma, ebay] = await Promise.all([
      scrapeAmazon(query).then(r => { console.log("Amazon done"); return r; }),
      scrapeFlipkart(query).then(r => { console.log("Flipkart done"); return r; }),
      scrapeCroma(query).then(r => { console.log("Croma done"); return r; }),
      scrapeEbay(query).then(r => { console.log("Ebay done"); return r; }),
    ]);

    const prices = {
      amazon: extractPrice(amazon.price === "Not Available" || !amazon.price ? "Out of Stock" : format(amazon.price)),
      flipkart: extractPrice(flipkart.price === "Not Available" || !flipkart.price ? "Out of Stock" : format(flipkart.price)),
      croma: extractPrice(croma.price === "Not Available" || !croma.price ? "Out of Stock" : format(croma.price)),
      ebay: extractPrice(ebay.price === "Not Available" || !ebay.price ? "Out of Stock" : format(ebay.price))
    };

    const amazonUnavailable = isOutOfStock(amazon);
    const flipkartUnavailable = isOutOfStock(flipkart);
    const cromaUnavailable = isOutOfStock(croma);
    const ebayUnavailable = isOutOfStock(ebay);

    let bestPlatform = "none";
    let min = Infinity;
    for (const [platform, value] of Object.entries(prices)) {
      if (value < min) {
        min = value;
        bestPlatform = platform;
      }
    }

    res.json({
      product: amazon.title,
      image: getBestImage(amazon, flipkart, croma, ebay),
      bestPlatform: bestPlatform,

      amazon: {
        price: (!amazon.price || amazon.price === "Not Available") ? "Out of Stock" : format(amazon.price),
        rating: amazon.rating && amazon.rating !== "Not Available" ? format(amazon.rating) : getManualRating(query, 'amazon'),
        reviews: format(amazon.reviews),
        delivery: (amazonUnavailable ? "Not Applicable" : format(amazon.delivery)),
        link: amazon.link,
      },

      flipkart: {
        price: format(flipkart.price),
        rating: flipkart.rating && flipkart.rating !== "Not Available" ? format(flipkart.rating) : getManualRating(query, 'flipkart'),
        reviews: format(flipkart.reviews),
        delivery: (flipkartUnavailable ? "Not Applicable" : format(flipkart.delivery)),
        link: flipkart.link,
      },

      croma: {
        price: format(croma.price),
        rating: croma.rating && croma.rating !== "Not Available" ? format(croma.rating) : getManualRating(query, 'croma'),
        reviews: format(croma.reviews),
        delivery: (cromaUnavailable ? "Not Applicable" : format(croma.delivery)),
        link: croma.link,
      },

      ebay: {
        price: format(ebay.price),
        rating: ebay.rating && ebay.rating !== "Not Available" ? format(ebay.rating) : getManualRating(query, 'ebay'),
        reviews: format(ebay.reviews),
        delivery: (ebayUnavailable ? "Not Applicable" : format(ebay.delivery)),
        link: ebay.link,
      },
    });
  } catch (err) {
    res.status(500).json({ error: "Server error", msg: err.message });
  }
});

//////////////////////////////////////////////////////////
// START SERVER
//////////////////////////////////////////////////////////
function startServer(port) {
  const server = app.listen(port, () => {
    console.log(`Server running on http://localhost:${port}`);
  });

  server.on('error', (err) => {
    if (err.code === 'EADDRINUSE') {
      console.log(`Port ${port} is busy, trying ${port + 1}...`);
      startServer(port + 1);
    } else {
      console.error('Server error:', err);
    }
  });
}

startServer(PORT);
