# Generador de personajes Shadowdark — Owlbear Rodeo extension

An [Owlbear Rodeo](https://www.owlbear.rodeo) extension that automates Shadowdark character creation for everyone at the table.

1. A player clicks **Crear**: rolls 6 × 3d6 for FUE, DES, CON, INT, SAB, CAR (rerolled until at least one is 14+), with modifiers.
2. The player picks one of the top 6 suggested classes (ranked by the class's `relevant-stats`).
3. The extension rolls ancestry (d12), PG (hit die + CON modifier, minimum 1), talent (2d6), background (d20) and gold (2d6 × 5 po).

Every player and the GM see the results in the panel's "Mesa" history, and get a notification when someone finishes a character. The GM has a configuration panel to enable/disable background tables and classes, and a button to clear the history.

## Requirements

- [Node.js](https://nodejs.org) 20.19+ or 22.12+ (includes `npm`)
- An Owlbear Rodeo account

## Project structure

```
public/
  manifest.json        Extension manifest (name, icon, popover size)
  data/sources.json    Classes and backgrounds — edit this to add content
  _headers             CORS header for Netlify (lets Owlbear read the manifest)
  icon.svg             Toolbar icon
src/
  generator.js         Dice and character rules (no Owlbear code)
  config.js            Loads and validates sources.json, enable/disable model
  popover.js           The panel UI (Crear, class choice, history)
  settings.js          GM configuration panel
  background.js        Shows notifications to everyone, even with the panel closed
  shared.js            Ids and text shared by the popover and background page
  markdown.js          **bold** / line-break formatting for class descriptions
test/                  Tests (run with npm test)
index.html             Panel page
background.html        Background page
```

## Test locally

1. Install dependencies (once):

   ```sh
   npm install
   ```

2. Start the dev server:

   ```sh
   npm run dev
   ```

   It serves the extension at `http://localhost:5173`. Check that
   `http://localhost:5173/manifest.json` opens in your browser and shows JSON.

3. In Owlbear Rodeo, add a custom extension with this exact URL:

   ```
   http://localhost:5173/manifest.json
   ```

   Then enable it in your room. The toolbar shows a **+** button that opens the generator.

4. Edit the code or `public/data/sources.json`, then reopen the panel to see the changes.

> **Only you can see the localhost version.** `localhost` always means "the computer running the browser", so players who join from another device can't load it. To test with players, deploy it (see below).

### Run the tests

```sh
npm test
```

Run this after every change to `public/data/sources.json`: one test validates the file and lists any problem (missing fields, a background table that isn't 1–20, talents that don't cover 2–12 on 2d6, etc.).

### Troubleshooting

| Problem | Cause / fix |
|---|---|
| `Unexpected token '<', "<!doctype "... is not valid JSON` when adding the extension | The URL is missing `/manifest.json`. The dev server answers unknown paths with the HTML page. |
| The GM panel shows a list of errors instead of switches | `sources.json` is invalid; the list says what and where. `npm test` shows the same errors. |
| Players don't see the extension | They can't reach `localhost`. Use the deployed version. |
| Changes don't show up | Reopen the panel. For changes to `manifest.json`, remove and re-add the extension. |

## Deploy to Netlify

The extension is a static site: `npm run build` produces the `dist/` folder, which is all you need to host.

### Option A: drag and drop (no Git needed)

1. Build:

   ```sh
   npm run build
   ```

2. Go to <https://app.netlify.com/drop>, sign in, and drag the **`dist`** folder onto the page.
3. Netlify gives you a URL like `https://random-name.netlify.app`. You can rename it under **Site configuration → Change site name**.
4. Check that `https://<your-site>.netlify.app/manifest.json` shows the JSON.

**To update:** run `npm run build` again and drag the new `dist` folder onto your site's **Deploys** page.

### Option B: Netlify CLI

```sh
npm run build
npx netlify-cli login                       # once
npx netlify-cli deploy --dir=dist --prod    # first time: choose "Create & configure a new site"
```

Run the last two commands (`build` and `deploy`) again for each update.

### Option C: automatic deploys from a Git repository

Push the project to GitHub/GitLab, then in Netlify choose **Add new site → Import an existing project** and use:

| Setting | Value |
|---|---|
| Build command | `npm run build` |
| Publish directory | `dist` |

Every push to the main branch then deploys automatically.

### Notes

- `public/_headers` is copied into `dist/` and adds `Access-Control-Allow-Origin: *`, which Owlbear Rodeo needs to read `manifest.json` from another site. Keep it.
- Host it at the root of a domain (as Netlify does). The manifest uses paths like `/icon.svg`, which break under a subfolder such as a GitHub Pages project site (`user.github.io/repo/`).

## Make it available to the table

1. The room owner (normally the GM) adds the extension using the deployed URL:

   ```
   https://<your-site>.netlify.app/manifest.json
   ```

2. Enable it in the room. Everyone who joins the room with the invite link — players and GM — gets the **+** button and the notifications. Players don't need to install anything.
3. Remove the `localhost` version from your extensions so you don't see two buttons.

## Adding classes and backgrounds

Edit `public/data/sources.json`. It's a list of sources; each source can have:

- `backgrounds`: a d20 table, `{ "1": "Nombre", ..., "20": "Nombre" }` (exactly 1–20). The GM enables or disables the whole table.
- `classes`: a list of classes with `name`, `hp-die`, `summary`, `description` (supports `**bold**` and line breaks), `relevant-stats` (a weight ≥ 0 for each of `fue`, `des`, `con`, `int`, `sab`, `car`) and `talents` (each with `values` and `result`; together the values must cover 2–12).

New sources and classes are enabled by default. After editing: `npm test`, `npm run build`, and redeploy. If you change `manifest.json`, also increase its `"version"`.
