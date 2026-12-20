# P.PANDA portfolio

Static site. Everything that goes online is in `docs/`; the host runs no build.

```
content/site.json        all text: brand, bio, email, projects, image order
DG PRTFLO-.../           original images, PDFs, videos (git-ignored, keep a backup)
scripts/build-media.js   originals -> WebP / WebM + docs/js/data.js
src/, tailwind.config.cjs   stylesheet source
docs/                    the website (index.html, css, js, media)
```

## Edit

1. Add or remove files in a project's folder, or edit `content/site.json`.
   `first` lists what comes first (item 1 is the cover); remaining files follow alphabetically.
   Use `"file.pdf#4"` for a single PDF page. Empty `year`, `location`, `client`, `role` are hidden.
2. `npm install` (first time only; also needs `ffmpeg` on PATH for videos)
3. `npm run update`
4. Preview with `npm run dev`, or open `docs/index.html`
5. Commit and push

Link straight to a project with `/#slug`, for example `/#bodhi-museum`.

## Deploy

Cloudflare Workers (static assets), configured in `wrangler.jsonc`. The GitHub repo is
connected in the Cloudflare dashboard, so every push to `main` publishes the site.
Build command: empty. Deploy command: `npx wrangler deploy`.
