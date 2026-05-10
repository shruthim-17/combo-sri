const axios = require("axios");
const SERP_API_KEY = '40ebf9366fe5616e5bdb53c8f73a30b57e98a306dd89108030f262b5e43b1a84';

async function testSerp(site) {
  try {
    const url = `https://serpapi.com/search.json?q=${encodeURIComponent('iphone site:' + site)}&api_key=${SERP_API_KEY}`;
    console.log(`Testing ${site}...`);
    const response = await axios.get(url, { timeout: 10000 });
    console.log(`${site} response length:`, response.data?.organic_results?.length);
  } catch (err) {
    console.log(`${site} error:`, err.message);
  }
}

async function run() {
  await Promise.all([
    testSerp('amazon.in'),
    testSerp('flipkart.com'),
    testSerp('croma.com'),
    testSerp('ebay.com')
  ]);
  console.log('Done');
}

run();
