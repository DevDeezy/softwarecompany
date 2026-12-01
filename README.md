# Northline

A single-page marketing site for **Northline**, a placeholder software studio that specializes in AI automation. The name is intentionally generic so it is easy to replace.

The page has a sticky header, a hero, services, an about section, a contact form, and a footer. It is a static site: HTML, CSS, and vanilla JavaScript, with no build step.

## Stack

- `index.html` — page structure
- `css/styles.css` — layout, dark theme, and motion
- `js/main.js` — menu, section highlighting, workflow animation, and form checks
- `assets/fonts/` — self-hosted Fraunces and Outfit (latin subset)
- `assets/favicon.svg`

Nothing is installed and nothing is compiled. Open the files or serve the folder.

## Run it locally

From this directory:

```bash
python3 -m http.server 8080
```

Then open [http://localhost:8080](http://localhost:8080).

Opening `index.html` directly in a browser also works. A local server is the closer match to GitHub Pages.

The contact form only validates in the browser. It does not send a message. The address `hello@northline.example` is a placeholder.

## Deploy on GitHub Pages

This repository is a project site, so Pages serves it from a subpath. Asset links are relative (`css/styles.css`, not `/css/styles.css`) and work there without a build.

1. Push this folder to the `main` branch.
2. On GitHub, open **Settings → Pages**.
3. Under **Build and deployment**, set **Source** to **Deploy from a branch**.
4. Choose branch **main** and folder **/ (root)**, then save.
5. After the deployment finishes, the site is at `https://<user>.github.io/<repository>/`.

For this repository that URL is `https://devdeezy.github.io/softwarecompany/`.

## Rename the studio

Search the project for these two strings and replace them:

- `Northline`
- `hello@northline.example`

They appear in `index.html` (including the title and the form confirmation) and in this README. The figures in the about section are labeled as placeholders.
