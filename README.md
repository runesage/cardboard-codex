# Board Game Shelf

A curated board game collection catalog with descriptions, player counts, complexity ratings, BoardGameGeek links, expansion checklists, and play session logging.

## Features

- **Collection browser** — Search, filter by category, sort by name/weight/rating/plays
- **Game night finder** — Filter by player count, time, and complexity
- **Game details** — Descriptions, mechanics, designers, year, BGG ratings
- **Expansion tracking** — Check off owned expansions, add custom ones
- **Play logging** — Record dates, players, and notes for each session
- **Wishlist** — Track games you want to add
- **Owner notes** — Personal notes on each game
- **Dark mode** — Automatic via system preference
- **BGG integration** — Links to BoardGameGeek for every game with a known ID

## How it works

```
collection.json          <- your collection (source of truth)
       |
scripts/sync.js          <- fetches data from BoardGameGeek API
       |
data/games.json          <- enriched game data (cached)
       |
scripts/build.js         <- injects data into template
       |
index.html               <- the page you open or publish
```

## Setup

```bash
npm install
```

## Usage

### Sync from BoardGameGeek

```bash
npm run sync
```

Fetches descriptions, ratings, expansions, mechanics, and more from the BGG API for every game in `collection.json`. Results are cached in `data/games.json` for 7 days.

If BGG's API requires authentication, set your API key:

```bash
BGG_API_KEY=your_key npm run sync
```

### Build the page

```bash
npm run build
```

Generates `index.html` from `src/template.html` and `data/games.json`.

### Add a game

Edit `collection.json` and add an entry:

```json
{ "bggId": 174430, "ownedExpansions": [], "notes": "" }
```

If you don't know the BGG ID, use the game name instead:

```json
{ "name": "Some Game", "ownedExpansions": [], "notes": "" }
```

The sync script will search BGG and fill in the ID.

### Track owned expansions

In `collection.json`, list the expansion names you own:

```json
{
  "bggId": 174430,
  "ownedExpansions": ["Gloomhaven: Forgotten Circles"],
  "notes": "My favorite game"
}
```

Or check them off in the web UI -- they are saved in your browser's localStorage.

## Data validation

The sync script checks:
- **Name mismatches** -- flags when your name differs from BGG's official name
- **Fuzzy search** -- if an exact match fails, shows top candidates so you can pick the right game
- **Expansion discovery** -- lists all known expansions for each game so you can spot missing ones

## Files

| File | Purpose |
|------|---------|
| `collection.json` | Your collection: games, wishlist, plays |
| `data/games.json` | BGG-enriched data (auto-generated, cached) |
| `src/template.html` | HTML template with CSS and JS |
| `scripts/sync.js` | BGG API sync script |
| `scripts/build.js` | Build script (template + data -> index.html) |
| `index.html` | Built page (auto-generated) |
