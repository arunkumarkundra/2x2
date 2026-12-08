# Matrix Studio

Make beautiful, presentation-ready 2×2 matrices in the browser. Add your data, name the axes and quadrants, pick a theme, and export a crisp PNG or SVG.

![Matrix Studio on desktop](screenshots/desktop.png)

Matrix Studio is a static web app: plain HTML, CSS and JavaScript with no build step, no framework, no server and no tracking. It installs as an app on phones and computers and keeps working offline.

## Features

- **Live editor.** Title, subtitle, footnote, axis names, low and high end labels, axis ranges with a movable split line, reversible axes, and a title and description for every quadrant.
- **Your data.** Points with name, x, y, optional size and optional group. Paste rows straight from Excel or Google Sheets, import or export CSV, drag points on the chart, double-click to add a point, and nudge with the arrow keys.
- **12 themes.** Boardroom, Editorial, Midnight, Blueprint, Pastel, Risograph, Consulting, Monochrome, Terracotta, Forest, Traffic light and Graphite, each previewed with your own data. Override any colour or the font pairing.
- **Layout options.** 4:3, 16:9, square or 4:5 canvas. Quadrant titles in the outer corners, top left or centred. Names beside points, numbered dots with a key, or no labels. Bubbles sized by value, colour by group with a legend, axis values, gridlines and a spotlight on one quadrant.
- **Smart labels.** Point labels are placed to avoid each other, the points and the quadrant titles.
- **10 templates.** Impact vs effort, Eisenhower, growth–share (BCG), risk matrix, stakeholder map, Ansoff, skill/will, vendor landscape, SWOT and a blank matrix.
- **Export and share.** PNG at 1600, 2400 or 3200 px with optional transparent background, SVG, copy image to the clipboard, project files (`.matrix.json`), and share links that carry the whole matrix in the URL.
- **Comfortable to use.** Undo and redo, keyboard shortcuts, autosave in the browser, drag and drop of CSV or project files, light and dark appearance, responsive layout for phones, tablets and desktops, and offline support.

## Run it locally

Open `index.html` in a browser and it works. For the full experience (offline support and install), serve the folder over HTTP:

```bash
# any one of these, from the project folder
python3 -m http.server 8080
npx serve .
```

Then open <http://localhost:8080>.

## Publish on GitHub Pages

1. Create a new repository on GitHub and upload the contents of this folder to it, keeping the folder structure. The `.github` folder must be included. (On the web, drag the files into **Add file → Upload files**. If `.github` is hidden on your computer, show hidden files first, or create `.github/workflows/deploy.yml` with **Add file → Create new file** and paste its contents.)
2. In the repository, open **Settings → Pages**. Under **Build and deployment → Source**, choose **GitHub Actions**.
3. Push to `main` (or run the **Deploy to GitHub Pages** workflow from the **Actions** tab). After a minute the site is live at `https://<your-user>.github.io/<repository>/`.

Prefer not to use Actions? Set **Source** to **Deploy from a branch**, pick `main` and `/ (root)`. The included `.nojekyll` file makes sure every file is served as is.

### Custom domain

Add your domain under **Settings → Pages → Custom domain** and follow GitHub's DNS instructions. Then update the `og:image` tag in `index.html` to the absolute URL of `og-image.png` (for example `https://matrix.example.com/og-image.png`) so link previews show the image everywhere.

### After you change files

The service worker loads the newest files whenever the user is online, so updates appear on the next visit. If you add or rename files, list them in `APP_FILES` in `sw.js` and bump `VERSION` there.

## Project structure

```
.
├── index.html              App markup and metadata
├── 404.html                Friendly not-found page that returns to the app
├── manifest.webmanifest    Install metadata (name, icons, colours)
├── sw.js                   Service worker for offline use
├── robots.txt
├── og-image.png            Link preview image (1200 × 630)
├── css/
│   └── styles.css          App interface styles, light and dark
├── js/
│   ├── config.js           Themes, font pairings, templates, defaults
│   ├── render.js           Layout engine, canvas drawing and SVG export
│   ├── data.js             Document format, CSV import/export, share links
│   └── app.js              State, undo, editor panel, interactions, exports
├── icons/                  Favicon, app icons, maskable icon, Apple touch icon
├── screenshots/            Store-style screenshots used by the manifest
└── .github/workflows/
    └── deploy.yml          Publishes the site to GitHub Pages
```

Scripts load in order: `config.js`, `render.js`, `data.js`, `app.js`. There are no dependencies to install.

## Customising

### Add a theme

Add an entry to `THEMES` in `js/config.js`. Quadrant arrays run top left, top right, bottom left, bottom right.

```js
{
  id: 'ocean', name: 'Ocean', f: 'inter',
  bg: '#f4f8fb', ink: '#0b2a3c', mut: '#4d6b7c', ax: '#0b2a3c',
  q: ['#e3eef5', '#0b5c8a', '#eef4f8', '#e3eef5'],     // quadrant fills
  qt: ['#0b2a3c', '#ffffff', '#0b2a3c', '#0b2a3c'],    // quadrant text
  pq: [null, '#ffffff', null, null],                   // point colour per quadrant (optional)
  pt: '#0b5c8a',                                       // default point colour
  pal: ['#0b5c8a', '#e76f51', '#2a9d8f', '#8d6cab', '#e9c46a', '#264653'], // group colours
  gap: 6, rad: 6, qs: 'fill'                           // gutter, corner radius, 'fill' | 'outline' | 'cross'
}
```

### Add a font pairing

Add it to `FP` in `js/config.js`, and add the families and weights to the Google Fonts link in `index.html`.

### Add a template

Add an entry to `TPL` in `js/config.js`. Points are rows of `[name, x, y, size, group]`. Any field you leave out uses the defaults.

## Data formats

**CSV import.** Columns in order `name, x, y, size, group`, or any order with a header row (names like `name`, `x`, `y`, `size`/`value`, `group`/`category` are recognised). Comma, semicolon and tab separators all work.

**Project file.** `.matrix.json` holds the full matrix: text, axes, quadrants, points, theme, colour overrides and display options. Open it from **Export → Open project file** or drop it on the page.

**Share links.** `#m=` followed by the compressed matrix. Opening a link loads that matrix and keeps the previous one one Undo away.

## Keyboard shortcuts

| Keys | Action |
| --- | --- |
| Ctrl/⌘ Z | Undo |
| Ctrl/⌘ Shift Z, Ctrl Y | Redo |
| Ctrl/⌘ S | Save a project file |
| Ctrl/⌘ E | Download PNG |
| Arrow keys | Nudge the selected point 1% (Shift for 5%) |
| Delete | Remove the selected point |
| Esc | Deselect or close a menu |
| ? | Shortcuts and tips |

## Browser support

Current versions of Chrome, Edge, Firefox and Safari on desktop and mobile. Copying images to the clipboard depends on the browser; downloading always works.

## Privacy

Everything runs on your device. Matrices are saved in your browser's local storage and are never uploaded. The only outside request is to Google Fonts for the typefaces; to avoid it, self-host the fonts and replace the stylesheet link in `index.html`.

## License

[MIT](LICENSE)
