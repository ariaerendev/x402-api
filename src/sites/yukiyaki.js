import { getJson } from "../common.js";

// ---- Indonesian number to words (terbilang) ----
const S = ["", "satu", "dua", "tiga", "empat", "lima", "enam", "tujuh", "delapan", "sembilan", "sepuluh", "sebelas"];
function tb(n) {
  if (n < 12) return S[n];
  if (n < 20) return tb(n - 10) + " belas";
  if (n < 100) return tb(Math.floor(n / 10)) + " puluh" + (n % 10 ? " " + tb(n % 10) : "");
  if (n < 200) return "seratus" + (n % 100 ? " " + tb(n % 100) : "");
  if (n < 1000) return tb(Math.floor(n / 100)) + " ratus" + (n % 100 ? " " + tb(n % 100) : "");
  if (n < 2000) return "seribu" + (n % 1000 ? " " + tb(n % 1000) : "");
  const units = [[1e12, "triliun"], [1e9, "miliar"], [1e6, "juta"], [1e3, "ribu"]];
  for (const [v, w] of units) if (n >= v) { const q = Math.floor(n / v), r = n % v; return tb(q) + " " + w + (r ? " " + tb(r) : ""); }
}
const words = (n) => (n === 0 ? "nol" : tb(n));

// ---- Kana to Hepburn romaji ----
const BASE = { あ: "a", い: "i", う: "u", え: "e", お: "o", か: "ka", き: "ki", く: "ku", け: "ke", こ: "ko", さ: "sa", し: "shi", す: "su", せ: "se", そ: "so", た: "ta", ち: "chi", つ: "tsu", て: "te", と: "to", な: "na", に: "ni", ぬ: "nu", ね: "ne", の: "no", は: "ha", ひ: "hi", ふ: "fu", へ: "he", ほ: "ho", ま: "ma", み: "mi", む: "mu", め: "me", も: "mo", や: "ya", ゆ: "yu", よ: "yo", ら: "ra", り: "ri", る: "ru", れ: "re", ろ: "ro", わ: "wa", ゐ: "i", ゑ: "e", を: "o", ん: "n", が: "ga", ぎ: "gi", ぐ: "gu", げ: "ge", ご: "go", ざ: "za", じ: "ji", ず: "zu", ぜ: "ze", ぞ: "zo", だ: "da", ぢ: "ji", づ: "zu", で: "de", ど: "do", ば: "ba", び: "bi", ぶ: "bu", べ: "be", ぼ: "bo", ぱ: "pa", ぴ: "pi", ぷ: "pu", ぺ: "pe", ぽ: "po", ゔ: "vu" };
const SMALL = { ゃ: "ya", ゅ: "yu", ょ: "yo", ぁ: "a", ぃ: "i", ぅ: "u", ぇ: "e", ぉ: "o" };
const toHira = (s) => s.replace(/[\u30A1-\u30F6]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) - 0x60));
function romaji(input) {
  const s = toHira(input); let out = ""; const unconverted = new Set(); let geminate = false;
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (ch === "っ") { geminate = true; continue; }
    if (ch === "ー") { out += out.slice(-1); continue; }
    let r = BASE[ch];
    if (r === undefined) { if (!/[\s\p{P}0-9A-Za-z]/u.test(ch)) unconverted.add(ch); out += ch; geminate = false; continue; }
    const nx = s[i + 1];
    if (nx && SMALL[nx]) {
      const y = SMALL[nx];
      if (["ya", "yu", "yo"].includes(y)) { r = r.endsWith("i") ? (["shi", "chi", "ji"].includes(r) ? r.slice(0, -1) : r.slice(0, -1) + "y") + y.slice(1) : r + y; if (r === "jya" || r === "ja") r = "ja"; }
      else r = (["shi", "chi", "ji"].includes(r) ? r.slice(0, -1) : r.slice(0, -1)) + y;
      i++;
    }
    if (geminate) { out += r.startsWith("ch") ? "t" + r : r[0] + r; geminate = false; } else out += r;
  }
  return { romaji: out.replace(/nb|nm|np/g, (m) => "m" + m[1]).replace(/n(?=[aiueoy])/g, (m, off, str) => m), unconverted: [...unconverted] };
}

export default {
  host: "api.yukiyaki.id",
  title: "Yuki Yaki Corner x402 API",
  tagline: "Pay-per-call Indonesian and Japanese food helpers for AI agents: terbilang (number to Indonesian words), kana to romaji, packaged-food barcode lookup with halal label flag, Indonesian prayer times. USDC on Base via x402.",
  intro: "Handy utilities from a Japanese-food corner in Jakarta: write invoice amounts in Indonesian words, romanize Japanese menu names, look up packaged food by barcode (Open Food Facts) and get daily prayer times for Indonesian cities.",
  guidance: "GET endpoints. /v1/id/terbilang?n=1250000 gives Indonesian words. /v1/jp/romaji?text=すし converts hiragana/katakana. /v1/food/barcode?code=EAN looks up packaged food (ingredients, allergens, halal label tag). /v1/id/prayer-times?city=Jakarta gives sholat times. Pay per call with x402 (USDC on Base).",
  verifyHash: "0b849b905fd8108d0629a658016494daeab50cab46673edb40332c6a014a7e52",
  footer: "Food data from Open Food Facts (ODbL, crowd-sourced); prayer times from AlAdhan (Kemenag method). Halal flag is only a label tag in the database, not a certification.",
  endpoints: [
    {
      path: "/v1/id/terbilang", price: "$0.001",
      description: "Convert a number to Indonesian words (terbilang), for invoices, receipts and cheques. Supports negatives, decimals and values up to 999 trillion. Returns the words, a 'rupiah' phrase and Rp formatting with dot separators.",
      input: { n: "1250000" },
      inputSchema: { properties: { n: { type: "string", description: "Number, e.g. 1250000 or 1250000.50" } }, required: ["n"] },
      output: { input: "1250000", words: "satu juta dua ratus lima puluh ribu", rupiahWords: "satu juta dua ratus lima puluh ribu rupiah", formatted: "Rp1.250.000" },
      handler: async (c) => {
        const raw = (c.req.query("n") || "").trim();
        if (!/^-?\d{1,15}(\.\d{1,2})?$/.test(raw)) return c.json({ error: "n must be a number with up to 15 integer digits and up to 2 decimals" }, 400);
        const neg = raw.startsWith("-"); const [ip, dp] = raw.replace("-", "").split(".");
        const n = Number(ip); let w = words(n);
        if (dp) w += " koma " + [...dp].map((d) => (d === "0" ? "nol" : S[Number(d)])).join(" ");
        if (neg) w = "minus " + w;
        return c.json({ input: raw, words: w, rupiahWords: w + " rupiah", formatted: (neg ? "-" : "") + "Rp" + ip.replace(/\B(?=(\d{3})+(?!\d))/g, ".") + (dp ? "," + dp : "") });
      },
    },
    {
      path: "/v1/jp/romaji", price: "$0.001",
      description: "Convert Japanese hiragana and katakana to Hepburn romaji (for example, ラーメン to raamen). Handles small kana, double consonants and long vowel marks. Kanji are not converted and are returned in 'unconverted'. Max 500 characters.",
      input: { text: "すし てんぷら ラーメン" },
      inputSchema: { properties: { text: { type: "string", description: "Hiragana/katakana text (max 500 chars)" } }, required: ["text"] },
      output: { text: "すし てんぷら ラーメン", romaji: "sushi tempura raamen", unconverted: [] },
      handler: async (c) => {
        const t = c.req.query("text") ?? "";
        if (!t || t.length > 500) return c.json({ error: "text required, max 500 chars" }, 400);
        const r = romaji(t);
        return c.json({ text: t, romaji: r.romaji, unconverted: r.unconverted });
      },
    },
    {
      path: "/v1/food/barcode", price: "$0.005",
      description: "Look up a packaged food product by barcode (EAN/UPC) in Open Food Facts: name, brand, quantity, ingredients, allergens, Nutri-Score, NOVA group, key nutrients per 100 g and whether the database carries a halal label tag. Returns 404 (not charged) if the product is unknown.",
      input: { code: "8996001600146" },
      inputSchema: { properties: { code: { type: "string", description: "Barcode digits (8 to 14)" } }, required: ["code"] },
      output: { code: "8996001600146", name: "Product name", brands: "Brand", quantity: "250 g", ingredients: "...", allergens: ["en:gluten"], nutriScore: "c", nova: 4, halalLabelTag: false, per100g: { energyKcal: 350, fat: 10, sugars: 5, salt: 1.2, proteins: 7 } },
      handler: async (c) => {
        const code = (c.req.query("code") || "").trim();
        if (!/^\d{8,14}$/.test(code)) return c.json({ error: "code must be 8 to 14 digits" }, 400);
        const d = await getJson(`https://world.openfoodfacts.org/api/v2/product/${code}.json?fields=product_name,brands,quantity,ingredients_text,allergens_tags,nutriscore_grade,nova_group,nutriments,labels_tags,countries_tags`, { ttl: 3600 });
        if (d.status !== 1 || !d.product) { const e = new Error("product not found"); e.status = 404; throw e; }
        const p = d.product, n = p.nutriments || {};
        return c.json({ code, name: p.product_name || null, brands: p.brands || null, quantity: p.quantity || null, ingredients: p.ingredients_text || null, allergens: p.allergens_tags || [], nutriScore: p.nutriscore_grade || null, nova: p.nova_group || null, halalLabelTag: (p.labels_tags || []).some((l) => /halal/.test(l)), labels: p.labels_tags || [], per100g: { energyKcal: n["energy-kcal_100g"] ?? null, fat: n.fat_100g ?? null, sugars: n.sugars_100g ?? null, salt: n.salt_100g ?? null, proteins: n.proteins_100g ?? null }, source: "Open Food Facts (ODbL)" });
      },
    },
    {
      path: "/v1/id/prayer-times", price: "$0.002",
      description: "Daily Islamic prayer times (Fajr, Dhuhr, Asr, Maghrib, Isha, sunrise) for an Indonesian city using the Kemenag RI calculation method via AlAdhan. Optional date in DD-MM-YYYY. Also works for other cities by setting country.",
      input: { city: "Jakarta", country: "Indonesia" },
      inputSchema: { properties: { city: { type: "string", description: "City name, e.g. Jakarta, Bandung, Surabaya" }, country: { type: "string", description: "Country, default Indonesia" }, date: { type: "string", description: "DD-MM-YYYY, default today" } }, required: ["city"] },
      output: { city: "Jakarta", country: "Indonesia", date: "27-11-2026", timezone: "Asia/Jakarta", timings: { Fajr: "04:04", Sunrise: "05:27", Dhuhr: "11:46", Asr: "15:11", Maghrib: "17:59", Isha: "19:10" }, method: "Kemenag RI" },
      handler: async (c) => {
        const city = (c.req.query("city") || "").trim(); const country = (c.req.query("country") || "Indonesia").trim(); const date = (c.req.query("date") || "").trim();
        if (!city || city.length > 60 || country.length > 60 || (date && !/^\d{2}-\d{2}-\d{4}$/.test(date))) return c.json({ error: "city required; date must be DD-MM-YYYY" }, 400);
        const u = `https://api.aladhan.com/v1/timingsByCity${date ? "/" + date : ""}?city=${encodeURIComponent(city)}&country=${encodeURIComponent(country)}&method=20`;
        const d = await getJson(u, { ttl: 600 });
        const t = d.data.timings;
        return c.json({ city, country, date: d.data.date.gregorian.date, hijri: d.data.date.hijri.date, timezone: d.data.meta.timezone, timings: { Fajr: t.Fajr, Sunrise: t.Sunrise, Dhuhr: t.Dhuhr, Asr: t.Asr, Maghrib: t.Maghrib, Isha: t.Isha }, method: "Kemenag RI (AlAdhan method 20)" });
      },
    },
    {
      path: "/v1/id/holidays", price: "$0.001",
      description: "Indonesian national public holidays for a year (2000 to next year): date, Indonesian and English name, and whether it is nationwide. Useful for business-day, shipping and opening-hours planning. Source: Nager.Date.",
      input: { year: "2027" },
      inputSchema: { properties: { year: { type: "string", description: "Four-digit year" } }, required: ["year"] },
      output: { year: 2027, count: 1, holidays: [{ date: "2027-01-01", name: "New Year's Day", localName: "Tahun Baru Masehi", nationwide: true }] },
      handler: async (c) => {
        const y = parseInt(c.req.query("year") || "", 10); const max = new Date().getUTCFullYear() + 1;
        if (!(y >= 2000 && y <= max)) return c.json({ error: `year must be 2000 to ${max}` }, 400);
        const d = await getJson(`https://date.nager.at/api/v3/PublicHolidays/${y}/ID`, { ttl: 86400 });
        return c.json({ year: y, count: d.length, holidays: d.map((h) => ({ date: h.date, name: h.name, localName: h.localName, nationwide: h.global })), source: "Nager.Date" });
      },
    },
  ],
};