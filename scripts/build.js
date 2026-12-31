import { readFileSync, writeFileSync, existsSync } from "fs";
import { join, dirname } from "path";
import { fileURLToPath } from "url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = join(__dirname, "..");
const DATA_PATH = join(ROOT, "data", "games.json");
const TEMPLATE_PATH = join(ROOT, "src", "template.html");
const OUTPUT_PATH = join(ROOT, "index.html");

function weightLabel(w) {
  if (!w || w <= 0) return "Unrated";
  if (w <= 1.5) return "Light";
  if (w <= 2.5) return "Light\u2013Medium";
  if (w <= 3.5) return "Medium";
  if (w <= 4.0) return "Medium\u2013Heavy";
  return "Heavy";
}

function categorize(game) {
  const cats = (game.categories || []).map((c) => c.toLowerCase());
  const mechs = (game.mechanics || []).map((m) => m.toLowerCase());
  if (mechs.some((m) => m.includes("cooperative"))) return "Cooperative";
  if (
    mechs.some((m) => m.includes("deck") && m.includes("build")) ||
    cats.some((c) => c.includes("deck"))
  )
    return "Deck Building";
  if (cats.some((c) => c.includes("party"))) return "Party";
  if (cats.some((c) => c.includes("card game"))) return "Card Game";
  if (
    cats.some(
      (c) =>
        c.includes("adventure") ||
        c.includes("exploration") ||
        c.includes("fantasy")
    )
  )
    return "Adventure";
  if (
    mechs.some((m) => m.includes("engine")) ||
    cats.some((c) => c.includes("economic"))
  )
    return "Engine Building";
  if (
    mechs.some((m) => m.includes("hidden") || m.includes("traitor")) ||
    cats.some((c) => c.includes("deduction") || c.includes("bluffing"))
  )
    return "Social Deduction";
  if (cats.some((c) => c.includes("strategy") || c.includes("political")))
    return "Strategy";
  return "Strategy";
}

function main() {
  if (!existsSync(DATA_PATH)) {
    console.error(
      "data/games.json not found. Run `npm run sync` first to fetch BGG data."
    );
    process.exit(1);
  }
  if (!existsSync(TEMPLATE_PATH)) {
    console.error("src/template.html not found.");
    process.exit(1);
  }

  const data = JSON.parse(readFileSync(DATA_PATH, "utf-8"));
  const template = readFileSync(TEMPLATE_PATH, "utf-8");

  // Transform game data for the frontend
  const games = data.games.map((g) => ({
    id: slugify(g.name),
    name: g.name,
    desc: g.description || "",
    players: g.players || [2, 4],
    time: g.time || g.maxTime || 60,
    weight: g.weight || 0,
    cat: g.category || categorize(g),
    mechanics: (g.mechanics || []).slice(0, 5),
    bggId: g.bggId,
    bggUrl: g.bggUrl || (g.bggId ? `https://boardgamegeek.com/boardgame/${g.bggId}` : null),
    imageUrl: g.imageUrl || g.thumbnail || null,
    expansions: (g.expansions || []).map((e) =>
      typeof e === "string" ? { name: e } : e
    ),
    avgRating: g.avgRating || 0,
    yearPublished: g.yearPublished || null,
    designers: (g.designers || []).slice(0, 3),
    ownedExpansions: g.ownedExpansions || [],
    notes: g.notes || "",
  }));

  const gamesJson = JSON.stringify(games)
    .replace(/</g, "\\u003c")
    .replace(/>/g, "\\u003e");

  const metaJson = JSON.stringify(data.meta || {})
    .replace(/</g, "\\u003c")
    .replace(/>/g, "\\u003e");

  const playsJson = JSON.stringify(data.plays || [])
    .replace(/</g, "\\u003c")
    .replace(/>/g, "\\u003e");

  const wishlistJson = JSON.stringify(data.wishlist || [])
    .replace(/</g, "\\u003c")
    .replace(/>/g, "\\u003e");

  let html = template
    .replace("/*GAMES_DATA*/", gamesJson)
    .replace("/*META_DATA*/", metaJson)
    .replace("/*PLAYS_DATA*/", playsJson)
    .replace("/*WISHLIST_DATA*/", wishlistJson);

  writeFileSync(OUTPUT_PATH, html);
  console.log(`Built index.html with ${games.length} games`);
}

function slugify(name) {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

main();
