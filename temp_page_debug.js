const axios = require('axios');
const cheerio = require('cheerio');

const urls = {
  croma: 'https://www.croma.com/sony-bluetooth-headphones/bc/b-0346-1014?srsltid=AfmBOooSgKrrTZ8ksXUhT3rJ_H3UjdAQDAwDVsCVvUiQRXWnxCsLFYET',
  ebay: 'https://www.ebay.com/b/Sony-Headphones/112529/bn_882209',
};

(async () => {
  for (const [name, url] of Object.entries(urls)) {
    try {
      const res = await axios.get(url, { headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)' } });
      const $ = cheerio.load(res.data);
      console.log('===', name, '===');
      console.log('img tags count', $('img').length);
      const examples = [];
      $('img').slice(0, 20).each((i, el) => {
        const src = $(el).attr('src') || $(el).attr('data-src') || $(el).attr('data-lazy-src');
        if (src) examples.push(src);
      });
      console.log(examples.slice(0, 20));
      console.log('title', $('title').text());
      console.log('---');
    } catch (err) {
      console.error(name, 'error', err.message);
    }
  }
})();
