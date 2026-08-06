# DDBME

Save your own D&D Beyond character sheet as personal Markdown notes — right from the page
you're viewing, as a Chrome/Firefox extension.

On a character sheet, DDBME reads what's already rendered on screen — ability scores,
saving throws, skills, senses, proficiencies, combat stats, actions/attacks, inventory,
features, and background — and turns it into clean, structured Markdown for your own
notes. On any other D&D Beyond page it falls back to converting the main article content
to Markdown.

## Features

- One-click **Generate** + **Preview** from the extension popup
- Structured export for character sheets (abilities, saves, skills, combat, actions, equipment, features)
- Generic HTML → Markdown conversion for everything else (rules pages, articles, etc.)
- Configurable external link handling (absolute D&D Beyond URLs, keep as-is, or strip)
- **Save** downloads the result as a `.md` file

## Installation

Grab the latest release from the [Releases page](https://github.com/kylecarlson/dndbeyond-md-export/releases)
— download the zip for your browser and unzip it somewhere permanent (don't install from
your Downloads folder, since deleting the zip later would break the extension).

**Chrome / Edge / Brave (or any Chromium browser):**

1. Download `ddbme-chrome-vX.Y.Z.zip` and unzip it.
2. Go to `chrome://extensions` (or your browser's equivalent).
3. Enable **Developer mode** (top right).
4. Click **Load unpacked** and select the unzipped folder.

**Firefox:**

1. Download `ddbme-firefox-vX.Y.Z.zip` and unzip it.
2. Go to `about:debugging` → **This Firefox** → **Load Temporary Add-on**.
3. Select the `manifest.json` inside the unzipped folder.

Firefox only supports unsigned extensions as *temporary* add-ons — it'll be removed when
you close the browser, and you'll need to re-load it each session. For a persistent
install, the extension would need to be signed and distributed through
[addons.mozilla.org](https://addons.mozilla.org/).

## Disclaimer

**For personal use only.** Not affiliated with Wizards of the Coast or D&D Beyond.

DDBME does not scrape, crawl, automate, or make any network requests on its own. It runs
only when you click **Generate** on a page you already have open and are already logged
into, and it reads nothing more than what your browser has already rendered on screen —
the same character sheet content you're looking at. There's no background polling, no bulk
fetching across pages or accounts, and no bypassing of login, paywalls, or access
restrictions: if the page hasn't loaded content because you don't have access to it, DDBME
can't export it either.

Only export content you have legal access to, and don't redistribute exported content. See
the in-popup disclaimer and [D&D Beyond's Terms of Service](https://www.dndbeyond.com/en/terms-conditions).

## Project structure

```
src/
  manifest.json        source manifest (processed by the build into dist/manifest.json)
  background/          MV3 service worker
  content/              content script that scrapes/converts the current page
  popup/                popup UI (HTML/CSS/JS)
  utils/                markdown conversion + settings storage
  constants/            shared message types
public/
  icons/                extension icons
dist/                   build output — this is the folder you "Load unpacked"
```

This is a normal [Vite](https://vitejs.dev/) + [vite-plugin-web-extension](https://github.com/aklinker1/vite-plugin-web-extension)
project: readable source lives in `src/`, and `npm run build` produces the actual
loadable extension in `dist/`. `dist/` and `node_modules/` are gitignored — don't commit them.

## Development

```bash
npm install
npm run build
```

Then in Chrome, go to `chrome://extensions`, enable **Developer mode**, click
**Load unpacked**, and select the `dist/` folder.

For Firefox:

```bash
npm run build:firefox
```

then load `dist/manifest.json` via `about:debugging` → **This Firefox** → **Load Temporary Add-on**.

To rebuild on every change during development, use `npm run dev` (or `npm run dev:firefox`) instead.

## License

[CC0 1.0 Universal](LICENSE) — public domain.
