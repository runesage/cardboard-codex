import { readFileSync, writeFileSync, mkdirSync, existsSync } from "fs";
import { join, dirname } from "path";
import { fileURLToPath } from "url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = join(__dirname, "..");
const COLLECTION_PATH = join(ROOT, "collection.json");
const DATA_DIR = join(ROOT, "data");
const CACHE_PATH = join(DATA_DIR, "games.json");

const BGG_API_V2 = "https://boardgamegeek.com/xmlapi2";
const BGG_API_V1 = "https://boardgamegeek.com/xmlapi";
const DELAY_MS = 1500; // be kind to BGG servers
let useV1 = false; // fall back to V1 if V2 requires auth

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

// Simple XML value extractor — BGG XML is predictable enough for this
function xmlAttr(xml, tag, attr) {
  const re = new RegExp(`<${tag}[^>]*?${attr}="([^"]*)"`, "i");
  const m = xml.match(re);
  return m ? m[1] : null;
}

function xmlContent(xml, tag) {
  const re = new RegExp(`<${tag}[^>]*>([\\s\\S]*?)</${tag}>`, "i");
  const m = xml.match(re);
  return m ? m[1].trim() : null;
}

function decodeEntities(s) {
  if (!s) return "";
  return s
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#10;/g, "\n")
    .replace(/&mdash;/g, "—")
    .replace(/&ndash;/g, "–")
    .replace(/&rsquo;/g, "'")
    .replace(/&lsquo;/g, "'")
    .replace(/&rdquo;/g, "\u201D")
    .replace(/&ldquo;/g, "\u201C")
    .replace(/&#\d+;/g, (m) => String.fromCharCode(+m.slice(2, -1)));
}

function extractLinks(xml, type, inbound = null) {
  const results = [];
  const re = new RegExp(
    `<link\\s+type="${type}"[^>]*?id="(\\d+)"[^>]*?value="([^"]*)"[^>]*?/?>`,
    "gi"
  );
  let m;
  while ((m = re.exec(xml))) {
    const chunk = m[0];
    const isInbound = chunk.includes('inbound="true"');
    if (inbound === null || inbound === isInbound) {
      results.push({ id: parseInt(m[1]), name: decodeEntities(m[2]) });
    }
  }
  return results;
}

async function fetchUrl(url) {
  const headers = {
    "User-Agent": "BoardGameShelf/1.0 (collection-tracker)",
    Accept: "application/xml, text/xml, */*",
  };
  // If we have a BGG API key (from env), add it
  if (process.env.BGG_API_KEY) {
    headers.Authorization = `Bearer ${process.env.BGG_API_KEY}`;
  }
  const res = await fetch(url, { headers });
  if (res.status === 202) {
    console.log("    BGG queuing request, retrying...");
    await sleep(3000);
    return fetchUrl(url);
  }
  if (res.status === 401 && !useV1) {
    console.log("    BGG V2 requires auth, falling back to V1 API...");
    useV1 = true;
    // Transform V2 URL to V1 equivalent
    const v1Url = url
      .replace(BGG_API_V2 + "/thing?id=", BGG_API_V1 + "/boardgame/")
      .replace(BGG_API_V2 + "/search?", BGG_API_V1 + "/search?");
    return fetchUrl(v1Url);
  }
  if (!res.ok) throw new Error(`HTTP ${res.status}: ${url}`);
  return res.text();
}

async function searchBgg(name) {
  console.log(`  Searching BGG for "${name}"...`);
  const api = useV1 ? BGG_API_V1 : BGG_API_V2;
  const url = useV1
    ? `${api}/search?search=${encodeURIComponent(name)}&exact=1`
    : `${api}/search?query=${encodeURIComponent(name)}&type=boardgame&exact=1`;
  const xml = await fetchUrl(url);

  // Extract first result's ID
  const idMatch = xml.match(/<(?:item|boardgame)\s[^>]*?(?:objectid|id)="(\d+)"/i);
  if (idMatch) {
    const foundName = xmlAttr(xml, "name", "value") || xmlContent(xml, "name");
    console.log(`    Found: BGG ID ${idMatch[1]}${foundName ? ` ("${foundName}")` : ""}`);
    if (foundName && foundName.toLowerCase() !== name.toLowerCase()) {
      console.log(`    NOTE: BGG name "${foundName}" differs from your name "${name}"`);
    }
    return parseInt(idMatch[1]);
  }

  // Try non-exact search
  console.log(`    Exact match failed, trying fuzzy search...`);
  const url2 = useV1
    ? `${api}/search?search=${encodeURIComponent(name)}`
    : `${api}/search?query=${encodeURIComponent(name)}&type=boardgame`;
  const xml2 = await fetchUrl(url2);

  // Collect all results and find best match
  const matches = [];
  const itemRe = /<(?:item|boardgame)\s[^>]*?(?:objectid|id)="(\d+)"[^>]*>/gi;
  let m;
  while ((m = itemRe.exec(xml2))) {
    const afterItem = xml2.slice(m.index, m.index + 500);
    const nameVal = afterItem.match(/(?:value="([^"]+)"|<name>([^<]+)<\/name>)/);
    if (nameVal) {
      matches.push({ id: parseInt(m[1]), name: nameVal[1] || nameVal[2] });
    }
  }

  if (matches.length) {
    // Score by similarity to input name
    const score = (candidate) => {
      const a = name.toLowerCase(), b = candidate.toLowerCase();
      if (a === b) return 100;
      if (b.includes(a) || a.includes(b)) return 80;
      const words = a.split(/\s+/);
      const matchedWords = words.filter(w => b.includes(w));
      return (matchedWords.length / words.length) * 60;
    };
    matches.sort((a, b) => score(b.name) - score(a.name));
    const best = matches[0];
    console.log(`    Best match: BGG ID ${best.id} ("${best.name}")`);
    if (best.name.toLowerCase() !== name.toLowerCase()) {
      console.log(`    NAME MISMATCH: You entered "${name}" but BGG has "${best.name}"`);
      console.log(`    Consider updating collection.json if this is wrong.`);
    }
    if (matches.length > 1) {
      console.log(`    Other candidates:`);
      matches.slice(1, 4).forEach(c => console.log(`      - ${c.name} (BGG ${c.id})`));
    }
    return best.id;
  }

  console.log(`    Not found on BGG`);
  return null;
}

function parseGameXml(xml, itemXml) {
  const name =
    decodeEntities(xmlAttr(itemXml, 'name[^>]*type="primary"', "value")) ||
    decodeEntities(xmlAttr(itemXml, "name", "value")) ||
    "Unknown";

  const rawDesc = xmlContent(itemXml, "description") || "";
  const description = decodeEntities(rawDesc)
    .replace(/<[^>]+>/g, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();

  // Truncate long descriptions to first 2-3 sentences for display
  const shortDesc = description
    .split(/(?<=[.!?])\s+/)
    .slice(0, 3)
    .join(" ")
    .slice(0, 500);

  const minPlayers = parseInt(xmlAttr(itemXml, "minplayers", "value")) || 1;
  const maxPlayers = parseInt(xmlAttr(itemXml, "maxplayers", "value")) || 4;
  const playTime = parseInt(xmlAttr(itemXml, "playingtime", "value")) || 60;
  const minTime = parseInt(xmlAttr(itemXml, "minplaytime", "value")) || playTime;
  const maxTime = parseInt(xmlAttr(itemXml, "maxplaytime", "value")) || playTime;
  const minAge = parseInt(xmlAttr(itemXml, "minage", "value")) || 0;
  const yearPublished = parseInt(xmlAttr(itemXml, "yearpublished", "value")) || null;
  const bggId = parseInt(xmlAttr(itemXml, "item", "id")) || parseInt(itemXml.match(/id="(\d+)"/)?.[1]);
  const imageUrl = xmlContent(itemXml, "image") || "";
  const thumbnailUrl = xmlContent(itemXml, "thumbnail") || "";

  // Stats
  const statsBlock = xmlContent(itemXml, "statistics") || "";
  const ratingsBlock = xmlContent(statsBlock, "ratings") || "";
  const avgRating =
    parseFloat(xmlAttr(ratingsBlock, "average", "value")) || 0;
  const bggRating =
    parseFloat(xmlAttr(ratingsBlock, "bayesaverage", "value")) || 0;
  const weight =
    parseFloat(xmlAttr(ratingsBlock, "averageweight", "value")) || 0;
  const numRatings =
    parseInt(xmlAttr(ratingsBlock, "usersrated", "value")) || 0;

  // Categories and mechanics
  const categories = extractLinks(itemXml, "boardgamecategory").map(
    (l) => l.name
  );
  const mechanics = extractLinks(itemXml, "boardgamemechanic").map(
    (l) => l.name
  );

  // Expansions — items that expand THIS game (inbound=true)
  const expansions = extractLinks(itemXml, "boardgameexpansion", true);

  // Designer and publisher
  const designers = extractLinks(itemXml, "boardgamedesigner").map(
    (l) => l.name
  );
  const publishers = extractLinks(itemXml, "boardgamepublisher")
    .slice(0, 3)
    .map((l) => l.name);

  return {
    bggId,
    name,
    description: shortDesc,
    fullDescription: description,
    players: [minPlayers, maxPlayers],
    time: playTime,
    minTime,
    maxTime,
    weight: Math.round(weight * 10) / 10,
    minAge,
    yearPublished,
    avgRating: Math.round(avgRating * 10) / 10,
    bggRating: Math.round(bggRating * 10) / 10,
    numRatings,
    categories,
    mechanics,
    expansions: expansions.map((e) => ({ bggId: e.id, name: e.name })),
    designers,
    publishers,
    imageUrl,
    thumbnailUrl,
    bggUrl: `https://boardgamegeek.com/boardgame/${bggId}`,
    fetchedAt: new Date().toISOString(),
  };
}

async function fetchGame(bggId) {
  console.log(`  Fetching BGG ID ${bggId}...`);
  const url = useV1
    ? `${BGG_API_V1}/boardgame/${bggId}?stats=1`
    : `${BGG_API_V2}/thing?id=${bggId}&stats=1`;
  const xml = await fetchUrl(url);

  // Extract the item block
  const itemMatch = xml.match(/<item[^>]*type="boardgame"[^>]*>[\s\S]*?<\/item>/);
  if (!itemMatch) {
    // Sometimes BGG wraps differently
    const itemMatch2 = xml.match(/<item[^>]*>[\s\S]*<\/item>/);
    if (!itemMatch2) throw new Error(`No item found for BGG ID ${bggId}`);
    return parseGameXml(xml, itemMatch2[0]);
  }
  return parseGameXml(xml, itemMatch[0]);
}

async function main() {
  console.log("Board Game Shelf — BGG Sync\n");

  if (!existsSync(DATA_DIR)) mkdirSync(DATA_DIR, { recursive: true });

  const collection = JSON.parse(readFileSync(COLLECTION_PATH, "utf-8"));
  let cache = {};
  if (existsSync(CACHE_PATH)) {
    try {
      const cached = JSON.parse(readFileSync(CACHE_PATH, "utf-8"));
      // Index by bggId
      for (const g of cached.games || []) {
        if (g.bggId) cache[g.bggId] = g;
      }
    } catch {}
  }

  const results = [];
  const errors = [];

  for (const entry of collection.games) {
    let bggId = entry.bggId || null;

    // Search BGG if we don't have an ID
    if (!bggId && entry.name) {
      await sleep(DELAY_MS);
      bggId = await searchBgg(entry.name);
      if (bggId) {
        entry.bggId = bggId; // update collection for future runs
      }
    }

    if (!bggId) {
      console.log(
        `  SKIP: "${entry.name}" — no BGG ID found. Add bggId manually to collection.json.`
      );
      errors.push(entry.name || "unknown");
      results.push({
        name: entry.name || "Unknown Game",
        bggId: null,
        description: "",
        players: [2, 4],
        time: 60,
        weight: 0,
        categories: [],
        mechanics: [],
        expansions: [],
        bggUrl: null,
        ownedExpansions: entry.ownedExpansions || [],
        notes: entry.notes || "",
      });
      continue;
    }

    // Check cache — re-fetch if older than 7 days
    const cached = cache[bggId];
    const cacheAge = cached
      ? (Date.now() - new Date(cached.fetchedAt).getTime()) / 86400000
      : Infinity;

    let gameData;
    if (cached && cacheAge < 7) {
      console.log(
        `  Using cached data for ${cached.name} (${bggId}) — ${Math.round(cacheAge)}d old`
      );
      gameData = cached;
    } else {
      try {
        await sleep(DELAY_MS);
        gameData = await fetchGame(bggId);
        console.log(
          `    ${gameData.name} — ${gameData.expansions.length} expansion(s), weight ${gameData.weight}`
        );
      } catch (err) {
        console.log(`    ERROR fetching ${bggId}: ${err.message}`);
        if (cached) {
          console.log(`    Using stale cache`);
          gameData = cached;
        } else {
          errors.push(`BGG ${bggId}`);
          continue;
        }
      }
    }

    // Merge user data from collection.json
    gameData.ownedExpansions = entry.ownedExpansions || [];
    gameData.notes = entry.notes || "";

    results.push(gameData);
  }

  // Write enriched data
  const output = {
    meta: collection.meta,
    generatedAt: new Date().toISOString(),
    games: results,
    wishlist: collection.wishlist || [],
    plays: collection.plays || [],
  };

  writeFileSync(CACHE_PATH, JSON.stringify(output, null, 2));
  console.log(`\nWrote ${results.length} games to data/games.json`);

  if (errors.length) {
    console.log(`\nWarnings — these games had issues:`);
    errors.forEach((e) => console.log(`  - ${e}`));
  }

  // Update collection.json with any discovered BGG IDs
  writeFileSync(COLLECTION_PATH, JSON.stringify(collection, null, 2));
  console.log("Updated collection.json with discovered BGG IDs");

  // Print expansion summary
  console.log("\n--- Expansion Summary ---");
  for (const g of results) {
    if (g.expansions && g.expansions.length > 0) {
      console.log(`${g.name}: ${g.expansions.length} expansion(s)`);
      g.expansions.forEach((e) => console.log(`  - ${e.name}`));
    }
  }
}

main().catch((err) => {
  console.error("Fatal error:", err);
  process.exit(1);
});
