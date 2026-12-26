# SafarStory — India Travel Map

Track every Indian state, union territory and district you've visited, keep trip notes, and export a 9:16 story card to share.

## Trip video

The **Trip video** tab turns a list of places into an animated map. Add places in order, pick how you travelled, drag the numbers to reorder, then share or save an MP4. The video is made in the browser, so it is never uploaded. To draw real roads and measure them, the coordinates of stops reached by road or rail are sent to a routing server: OSRM's public one by default, which is meant for light use. Set `VITE_ROUTING_URL` at build time to use another OSRM server. Each stop gets a photo, either your own (kept in your browser) or, unless you turn off *Photos of places from Wikipedia*, the lead image of the place's Wikipedia article; for that the place's name, country and coordinates are sent to Wikipedia. Those photos come from Wikimedia Commons under their own free licences, so credit them if you publish the video. Map data is in `public/data/trip` (Natural Earth; places from [GeoNames](https://www.geonames.org), CC BY 4.0).

## Your data stays with you

There is no account. Everything you mark is saved in your own browser (`localStorage`). Other people using the same link see only their own map, never yours.

Because of that:
- Your map doesn't sync between your phone and laptop.
- Clearing your browser data erases your map.

## Run locally

```bash
bun install   # or: npm install
bun run dev   # or: npm run dev
```

Pushes to `main` deploy automatically to GitHub Pages.

To publish to Cloudflare Pages (project `safarstory`): `tools/deploy.sh`. It needs wrangler logged in.
