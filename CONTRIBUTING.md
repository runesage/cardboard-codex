# Contributing to Cardboard Codex

## Adding a game

1. Find the game on [BoardGameGeek](https://boardgamegeek.com). The BGG ID is the number in the URL:
   `boardgamegeek.com/boardgame/174430/gloomhaven` → BGG ID is `174430`

2. Edit `collection.json` and add an entry to the `games` array:
   ```json
   { "bggId": 174430, "ownedExpansions": [], "notes": "" }
   ```

3. Open a pull request. CI will:
   - Validate your JSON and check for duplicates
   - Test that the site builds

4. Once merged, a workflow automatically:
   - Fetches game data from BoardGameGeek (name, description, player count, weight, expansions, etc.)
   - Rebuilds the site
   - Deploys to GitHub Pages

## No BGG ID?

If the game isn't on BoardGameGeek, use a `name` instead:
```json
{ "name": "My Obscure Game", "ownedExpansions": [], "notes": "" }
```

The sync script will try to find it on BGG. If it can't, the game appears with minimal data until manually enriched.

## Tracking owned expansions

If you own expansions, list their BGG IDs:
```json
{ "bggId": 174430, "ownedExpansions": [226868, 291457], "notes": "" }
```

## Local development

```bash
npm run sync   # fetch/refresh data from BGG (needs BGG_API_KEY env var)
npm run build  # rebuild index.html from data
```

Set `BGG_API_KEY` in your environment or as a GitHub repository secret for CI.
