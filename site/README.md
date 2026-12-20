# XR Build homepage

`start/` is the source for **https://xrbuild.dev/**, not a separate route. The homepage links to the app launcher, UI Kit and developer guides. Native links and disclosures work without scripts, WebGL or a headset.

## Build and preview

From `site/` with Node.js 22 or later:

```
npm ci
npm run dev            # local source at 127.0.0.1:5190
npm run assets         # refresh icons, web manifest and social images after a visual change
npm run build:docs     # build dist/ and update only homepage-owned files in ../docs/
npm run preview        # serve dist/ at 127.0.0.1:5191
```

`npm run build` alone creates the portable `dist/` folder. Asset URLs are relative; the canonical URL, social metadata and external destinations refer to the public site and repository. No app publisher is needed. The image generator and browser checks use Playwright. Set `XRB_TEST_BROWSER` to a Chrome executable to select it explicitly, or install the pinned Chromium with `npx playwright install chromium`.

## Publishing

Commit the source, `landing-output.json` and generated `docs/` changes together. GitHub Pages serves `main`'s `docs/` directly. `scripts/site.mjs` at the repository root removes obsolete homepage files listed in the previous manifest and refuses unowned collisions. Never put `CNAME`, `.nojekyll`, `.well-known/`, `.xrb-publications.json`, `apps/` or `uikit/` in homepage output. App publications can still change independently.

CI builds the page, runs `npm test` and `npm run test:browser` against `dist/`, verifies the publication checks in `scripts/`, and checks that regeneration leaves the committed output unchanged. After Pages deploys, open `/`, follow `#examples` and `#guides`, expand both questions, and check `/apps/`, `/apps/ui-kit/` and `/uikit/` on the same domain.

## Artwork and type

- `start/mark.svg` supplies the XR favicon family. The monitor, cube, cloud and arrow are original line drawings.
- `public/assets/landing/launcher.png` and `ui-kit.png` are XR Build’s own icons, copied from the launcher and UI Kit publications. These are independent copies so rebuilding the homepage never reads or writes an app's files.
- Space Grotesk (Google Fonts revision `00a38a53f92aef923b9353f40128e8f4552ddae4`) and Archivo Black (`94a7d81318e438525a5285e07ab72c050fdfeb44`) ship locally under the SIL Open Font License 1.1. Full notices are beside the fonts in `public/assets/landing/fonts/OFL.txt` and `archivo-black-OFL.txt` and travel with the build.
