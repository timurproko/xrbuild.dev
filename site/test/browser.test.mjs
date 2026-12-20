import assert from 'node:assert/strict';
import path from 'node:path';
import { test } from 'node:test';
import { preview } from 'vite';
import { launchBrowser } from '../scripts/browser.mjs';

const root = path.resolve(import.meta.dirname, '..');
const github = 'https://github.com/timurproko/xrbuild';
const site = 'https://xrbuild.dev/';

// The homepage must remain usable without JavaScript, WebGL or any remote assets.
test('production homepage: examples and guides at the site root', async t => {
  const server = await preview({ configFile: path.join(root, 'vite.config.mjs'), preview: { host: '127.0.0.1', port: 0 }, logLevel: 'error' });
  const origin = `http://127.0.0.1:${server.httpServer.address().port}`;
  const browser = await launchBrowser();
  t.after(async () => {
    await browser.close();
    await new Promise(resolve => server.httpServer.close(resolve));
  });
  const page = await browser.newPage({ javaScriptEnabled: false, viewport: { width: 1440, height: 960 } });
  const unexpected = [];
  page.on('request', request => { if (new URL(request.url()).origin !== origin) unexpected.push(request.url()); });
  page.on('response', response => { if (!response.ok()) unexpected.push(response.url()); });
  await page.goto(origin);
  await page.evaluate(() => document.fonts.ready);

  await t.test('root identity and share metadata describe the new homepage', async () => {
    assert.equal(await page.title(), 'Get started with XR Build');
    assert.equal(await page.locator('h1').innerText(), await page.title());
    assert.equal(await page.locator('h1 + p').innerText(), 'Try a 3D app in your browser. Build your own for screens and headsets with three.js.');
    assert.equal(await page.locator('link[rel=canonical]').getAttribute('href'), site);
    assert.equal(await page.locator('meta[property="og:url"]').getAttribute('content'), site);
    assert.equal(await page.locator('meta[name="twitter:card"]').getAttribute('content'), 'summary_large_image');
    assert.equal(await page.locator('meta[property="og:image:width"]').getAttribute('content'), '2400');
    assert.equal(await page.locator('meta[property="og:image:height"]').getAttribute('content'), '1260');
    for (const attr of ['property="og:image"', 'name="twitter:image"']) {
      assert.equal(await page.locator(`meta[${attr}]`).getAttribute('content'), site + 'assets/social/landing-wide.png');
    }
    assert.deepEqual(await page.locator('h2').allTextContents(), ['Examples', 'Guides']);
    assert.deepEqual(await page.locator('h3').allTextContents(), ['App launcher', 'UI Kit', 'Windows setup', 'UI components', 'WebXR publishing']);
    assert.equal(await page.locator('script, canvas, form, dialog, button').count(), 0);
  });

  await t.test('the whole of each block leads directly to its public destination', async () => {
    const links = await page.locator('a').evaluateAll(nodes => nodes.map(a => [a.textContent.trim(), a.getAttribute('href')]));
    assert.deepEqual(links, [
      ['XR BUILD', '#top'], ['Examples', '#examples'], ['Guides', '#guides'], ['GitHub', github],
      ['Open launcher', site + 'apps/'], ['Try UI Kit', site + 'apps/ui-kit/'],
      ['Requirements', github + '#requirements'], ['See code', github + '/tree/main/packages/ui-kit'],
      ['Read guide', github + '/tree/main/embedded/plugins/publisher-webxr'],
    ]);
    for (const icon of await page.locator('article > :first-child').all()) {
      await icon.scrollIntoViewIfNeeded();
      assert.ok(await icon.evaluate(el => {
        const box = el.getBoundingClientRect();
        return document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2) === el.parentElement.querySelector('a');
      }));
    }
  });

  await t.test('local type, app icons and guide line art render without a graphics context', async () => {
    assert.deepEqual(unexpected, []);
    assert.deepEqual(await page.evaluate(() => [...document.fonts].filter(f => f.status === 'loaded').map(f => f.family.replaceAll('"', '')).sort()),
      ['Archivo Black', 'Space Grotesk']);
    assert.deepEqual(await page.locator('article img').evaluateAll(images => images.map(i => [i.getAttribute('src'), i.naturalWidth])),
      [['./assets/landing/launcher.png', 512], ['./assets/landing/ui-kit.png', 512]]);
    const drawings = await page.locator('#guides svg').evaluateAll(icons => icons.map(icon => {
      const box = icon.getBBox(), view = icon.viewBox.baseVal;
      return icon.clientWidth > 0 && box.width > 0 && box.height > 0 && box.x >= 0 && box.y >= 0 &&
        box.x + box.width <= view.width && box.y + box.height <= view.height && getComputedStyle(icon).stroke !== 'none';
    }));
    assert.deepEqual(drawings, [true, true, true]);
  });

  await t.test('keyboard jumps focus the selected section and Tab reaches its question and links', async () => {
    for (const id of ['examples', 'guides']) {
      await page.locator(`nav a[href="#${id}"]`).press('Enter');
      await page.waitForURL(`${origin}/#${id}`);
      assert.equal(await page.evaluate(() => document.activeElement.id), id);
      for (const control of await page.locator(`#${id} summary, #${id} a`).all()) {
        await page.keyboard.press('Tab');
        assert.ok(await control.evaluate(el => el.matches(':focus-visible') && getComputedStyle(el).outlineStyle !== 'none'));
      }
    }
    await page.getByRole('link', { name: 'XR Build, back to top' }).press('Enter');
    await page.waitForURL(`${origin}/#top`);
    assert.equal(await page.evaluate(() => scrollY), 0);
  });

  await t.test('both inline answers toggle independently by keyboard without scripts', async () => {
    const questions = page.locator('summary');
    assert.deepEqual(await questions.allTextContents(), ['Need a headset?', 'What is WebXR?']);
    assert.equal(await page.locator('details[open]').count(), 0);
    await questions.first().press('Enter');
    await questions.last().press('Space');
    assert.deepEqual(await page.locator('details p:visible').allTextContents(), [
      'No. You can try the UI Kit with just a mouse.',
      'It lets web apps use virtual or augmented reality on compatible devices.',
    ]);
    await questions.last().press('Enter');
    assert.equal(await page.locator('details p:visible').count(), 1);
    await questions.first().press('Space');
    assert.equal(await page.locator('details p:visible').count(), 0);
  });

  await t.test('rows align on desktop and tablet and stack without clipping on phones', async () => {
    for (const width of [320, 375, 560, 561, 720, 735, 736, 1024, 1440, 1920]) {
      await page.setViewportSize({ width, height: 900 });
      for (const expanded of [false, true]) {
        if (expanded) for (const summary of await page.locator('summary').all()) await summary.click();
        const layout = await page.evaluate(() => {
          const tiles = [...document.querySelectorAll('article')];
          const rows = new Set(tiles.map(tile => tile.getBoundingClientRect().top));
          const clipped = [document.documentElement, ...document.querySelectorAll('main *')]
            .filter(el => el.clientWidth && el.scrollWidth > el.clientWidth + 1).map(el => el.tagName);
          return { rows: rows.size, clipped };
        });
        assert.deepEqual(layout, { rows: width <= 560 ? 5 : 2, clipped: [] }, `width ${width}, answers open: ${expanded}`);
        assert.equal(await page.locator('nav a:visible').count(), width <= 735 ? 1 : 3);
      }
      for (const summary of await page.locator('summary').all()) await summary.click();
    }
  });

  await t.test('text remains readable against its actual panels, including open answers and focused links', async () => {
    for (const summary of await page.locator('summary').all()) await summary.press('Enter');
    await page.locator('article a').first().focus();
    const ratios = await page.locator('a, b, h1, h2, h3, p, summary').evaluateAll(nodes => {
      const luminance = color => {
        const [r, g, b] = color.match(/\d+/g).map(value => Number(value) / 255)
          .map(c => c <= .04045 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4);
        return .2126 * r + .7152 * g + .0722 * b;
      };
      return nodes.map(el => {
        let panel = el;
        while (getComputedStyle(panel).backgroundColor === 'rgba(0, 0, 0, 0)') panel = panel.parentElement;
        const text = luminance(getComputedStyle(el).color), background = luminance(getComputedStyle(panel).backgroundColor);
        return [el.textContent, (Math.max(text, background) + .05) / (Math.min(text, background) + .05)];
      });
    });
    for (const [label, ratio] of ratios) assert.ok(ratio >= 4.5, `${label}: ${ratio}`);
    t.diagnostic(`Minimum text contrast: ${Math.min(...ratios.map(([, ratio]) => ratio)).toFixed(2)}:1`);
  });
});
