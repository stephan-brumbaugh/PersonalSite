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

## Switch brumbaugh.fyi over (when you're happy with it)

With the os-caddy plugin on OPNsense:

1. **Services → Caddy Web Server → Reverse Proxy → Domains:** add `brumbaugh.fyi`.
2. **Handlers:** point it at `<truenas-ip>` port `13110`.
3. **DNS:** change `brumbaugh.fyi`'s records from GitHub Pages to your home's public IP. If your IP changes, use dynamic DNS (OPNsense's os-ddclient).
4. **Firewall:** allow WAN TCP 80 and 443 to the firewall. Move the OPNsense web GUI off 443 first (**System → Settings → Administration**).
5. **GitHub:** in the repo's **Settings → Pages**, remove the custom domain (or turn Pages off), so GitHub stops claiming `brumbaugh.fyi`.

**Recommended:** in the Caddy plugin, add an access list for the paths `/admin*` and `/api/admin*` that only allows your LAN and VPN. The editor can then only be reached from home or over your VPN. It has its own password and locks out an address after 5 wrong tries, but this adds a second layer.

## Using the editor

- **Photo365:** **Add today's photo** opens your camera or library. The date comes from the photo itself, so a photo uploaded a day late still lands on the right day. Each day can have a short caption and a longer post. Days before the start date (Settings) are labeled *Practice*; from then on they're *Day 1, Day 2…*
- **Writing:** blog posts in Markdown, with Heading, Bold, Link, Image (uploads and inserts) and Preview buttons. New posts start as drafts.
- **Media:** upload many photos and videos at once and sort them into albums.
- **Stay in touch, Projects, Goods, Bookmarks, Talent, Resume, Updates:** Add, tap an item to edit, and use the arrows to reorder. **Hide from the site** takes something down without deleting it. Links left empty are hidden.
- **Resume:** put each bullet point on its own line in *Details*.
- **Settings:** name, tagline, location, accent colors, default theme, Photo365 start date, and footer note.
- **Download backup** (sidebar) saves all your content as one file. The app also keeps its last 50 saves in `data/backups`.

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
