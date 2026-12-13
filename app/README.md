# brumbaugh.fyi (self-hosted version)

The new personal site and its content editor, in one small app that runs on TrueNAS.

- **The site** (`/`): sidebar layout with Home, About, Photo365, Resume, Projects, Writing, Bookmarks, Goods, Talent and Media. There's a Light / Dark / Auto switch at the top right. Auto follows the visitor's device and is the default.
- **The editor** (`/admin`): sign in to add and edit everything, from a phone or a computer. It can be added to your home screen like an app. Settings has the accent colors (light and dark) with a live preview, and the default theme.

This lives in the `app/` folder so the current GitHub Pages site at the top of the repo keeps working until you switch over.

## How updates get to the NAS

The same setup as Ex Libris:

1. A change is committed to `main` in this repo (by you, or by Claude).
2. GitHub builds the app automatically (`.github/workflows/personal-site-image.yml`) and publishes it as `ghcr.io/stephan-brumbaugh/personal-site:latest`. It takes about 2–3 minutes; you can watch it on the repo's **Actions** tab.
3. In TrueNAS: **Apps → personal-site → Update**, or stop and start the app. It always pulls the newest image.

Nothing is copied onto the NAS by hand. Your content (posts, photos, settings) lives in the data folder on the NAS, not in GitHub, so updates never touch it.

## Install on TrueNAS SCALE (once)

1. **Create a dataset** for the app's data, for example `/mnt/HomeLab/personal-site/data`. Give the TrueNAS `apps` user (568) write access to it. Back this dataset up; it holds everything you post.
2. **Install the app.** Go to **Apps → Discover Apps → ⋮ → Install via YAML** and paste `app/compose.yml` from this repo. Before saving:
   - change `ADMIN_PASSWORD` to a long passphrase
   - change the dataset path if yours is different
   - for a first test over plain http on your LAN, set `SECURE_COOKIE` to `"false"`. Set it back to `"true"` once the site is behind Caddy with HTTPS. Otherwise the editor won't stay signed in over http.
3. **Open it.** The site is at `http://<truenas-ip>:13110` and the editor at `http://<truenas-ip>:13110/admin`.
4. **Bring over Photo365.** In the editor, open **Photo365** and press **Import from the old site** at the bottom. It copies every post from the current GitHub Pages version and downloads each photo from Cloudinary onto the NAS. Days already imported are skipped, so you can press it again right before you switch over to catch the newest days.

### If the app won't start

Open `http://<truenas-ip>:13110` in a browser. If something is set up wrong (password too short, or a data folder the app can't write to), the app stays running and shows a page that says what to fix.

If it stops right away and that page never loads, read the log from **System → Shell** in TrueNAS:

```
sudo docker logs personal-site --tail 50
```

If it says `No such container`, the image never downloaded. See the next paragraph.

If the install says the image can't be pulled ("denied" or "unauthorized"), the package isn't public yet. On GitHub go to your profile → **Packages → personal-site → Package settings → Change visibility → Public**. This only needs doing once.

## Putting it on the internet

Do it in two stages, so the old Photo365 phone app keeps working until you're ready to retire it.

**Stage 1: `new.brumbaugh.fyi`.** Put the new site on a subdomain through Caddy on OPNsense. `brumbaugh.fyi` and its Photo365 app stay on GitHub Pages, untouched.

1. Move the OPNsense web GUI off ports 80/443 (**System → Settings → Administration**: TCP Port 8443, tick *Disable web GUI redirect rule*).
2. Install **os-caddy** (**System → Firmware → Plugins**).
3. **Firewall → Rules → WAN** and **LAN**: allow TCP 80 and TCP/UDP 443 to *This Firewall*. Don't port-forward anything to TrueNAS.
4. At your DNS host, add an A record `new` pointing to your home's public IP. Leave the existing brumbaugh.fyi records alone.
5. **Services → Caddy Web Server → General Settings**: Enabled, set *Acme Email*, Apply.
6. **Reverse Proxy → Domains**: `https://` `new.brumbaugh.fyi`, Certificate *Auto HTTPS*.
7. **Reverse Proxy → Handlers**: domain `https://new.brumbaugh.fyi`, upstream `http://<truenas-ip>` port `13110`. Save and Apply.
8. Optional but recommended: an Access List (**Reverse Proxy → HTTP Access → Access Lists**) with your LAN and VPN subnets, applied to extra handlers for `/admin*`, `/api/admin*` and `/api/login`, so the editor only answers from home or over VPN.
9. In the TrueNAS app, make sure `SECURE_COOKIE` is `"true"`.

**Stage 2: `brumbaugh.fyi` itself (later).** When you're ready to post Photo365 from the new editor instead of the old app:

1. In the editor, run **Photo365 → Import from the old site** one last time.
2. In Caddy, add a domain for `brumbaugh.fyi` (and `www.brumbaugh.fyi` if you use it) with the same handler(s).
3. At your DNS host, replace GitHub Pages' records for `brumbaugh.fyi` with your home IP.
4. In the repo's **Settings → Pages**, remove the custom domain.

Old links forward automatically (`/photo365`, day share pages, `add.html`, `resume.html`). The old phone app removes itself the next time it opens. Add `https://brumbaugh.fyi/admin` to your home screen in its place.

## Using the editor

- **Photo365:** **Add today's photo** opens your camera or library. The date comes from the photo itself, so a photo uploaded a day late still lands on the right day. Each day can have a short caption and a longer post. Days before the start date (Settings) are labeled *Practice*; from then on they're *Day 1, Day 2…*
- **Writing:** blog posts in Markdown, with Heading, Bold, Link, Image (uploads and inserts) and Preview buttons. New posts start as drafts.
- **Media:** upload many photos and videos at once and sort them into albums.
- **Stay in touch, Projects, Goods, Bookmarks, Talent, Resume, Updates:** Add, tap an item to edit, and use the arrows to reorder. **Hide from the site** takes something down without deleting it. Links left empty are hidden.
- **Resume:** put each bullet point on its own line in *Details*.
- **Settings:** name, tagline, location, accent colors, default theme, Photo365 start date, and footer note.
- **Download backup** (sidebar) saves all your content as one file. The app also keeps its last 50 saves in `data/backups`.

## Photo365 phone app

The original Photo365 app (the `photo365/` folder at the top of this repo) is still how you post. It's served unchanged at `https://brumbaugh.fyi/photo365/`, read straight from this repo:
- Posting saves to `photo365/entries.json` on GitHub and the photo to Cloudinary, the same as before.
- The Instagram share works as before.
- Day share pages live under `photo365/day/`.

This site copies the app's posts into its own Photo365 every 5 minutes (`PHOTO365_SYNC_MINUTES`), downloading each photo onto the NAS. Caption edits and deletions in the app carry over. A day you add yourself in the editor is never overwritten. **Photo365 → Sync now** in the editor runs it immediately.

## Visits

The editor's **Visits** page shows page views and visitors: today, the last 7 and 30 days, and all time. It also has a 30-day chart, your top pages, and which sites sent people to you.

- No cookies, and no IP addresses are stored. A visitor is counted with a one-way scrambled code that changes every day.
- Your own browsing isn't counted while you're signed in to the editor on that device. Obvious bots are skipped.
- To show the total publicly, tick **Show the total visit count in the site footer** in Settings.
- Counts are kept in `data/stats.json` (saved every 30 seconds and when the app stops).

## Uploads

- Photos are resized to 2400 px WebP with a 640 px thumbnail. Location and camera data are removed from what the site shows.
- Full-size originals are kept in `data/originals`, which is never served publicly.
- Videos are stored as uploaded; MP4 (H.264) plays everywhere. The limit is 1 GB per file (`MAX_UPLOAD_MB`).

## Settings (environment variables)

| Variable | Default | |
|---|---|---|
| `ADMIN_PASSWORD` | — | Editor password, 10+ characters. Required. |
| `SECURE_COOKIE` | `true` | `false` only for testing over plain http. |
| `SESSION_DAYS` | `30` | How long a device stays signed in. |
| `MAX_UPLOAD_MB` | `1024` | Largest upload. |
| `GOOGLE_BOOKS_API_KEY` | — | Optional. Book lookup uses Open Library first and borrows Google Books summaries when Google allows it. A free key (Google Cloud console → enable the Books API → create an API key) stops Google refusing with 429. |
| `PHOTO365_IMPORT_URL` | this repo's `photo365/entries.json` | Where the import reads old posts from. |
| `PHOTO365_CLOUD_NAME` | `lq3xdpot` | Cloudinary account the old photos are in. |

## Working on it locally

Node 20.9+: `cd app && npm install && npm test`, then `ADMIN_PASSWORD='your passphrase' SECURE_COOKIE=false npm start` and open `http://localhost:8080`.

```
server.js       web server, API, sign-in, uploads, Photo365 import
seed.json       starting content (used only on the very first start)
public/         the site
admin/          the editor
test/smoke.js   quick check that runs before every build
compose.yml     paste into TrueNAS → Install via YAML
```
