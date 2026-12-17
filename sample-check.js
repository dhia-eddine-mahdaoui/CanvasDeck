import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const revision = (process.env.REVISION || 'local').replace(/[^\w.-]/g, '-');
const evidence = fileURLToPath(new URL('./evidence/', import.meta.url));
await mkdir(evidence, { recursive: true });
const browser = await chromium.launch({ channel: 'chrome', headless: true });
try {
  const page = await browser.newPage({ viewport: { width: 3200, height: 1100 } });
  await page.goto(new URL('./sample/dist/index.html', import.meta.url).href);
  page.setDefaultTimeout(4000);
  const select = (id, value) => page.selectOption('#' + id, value);
  const title = state => page.frameLocator('#' + state).locator('a.episode-teaser__title');
  const headline = page.locator('#headline');
  const duration = page.locator('#duration');
  const defaults = {};
  for (const lang of ['en', 'ar']) {
    await select('locale', lang);
    defaults[lang] = await headline.inputValue();
    const longTitle = lang === 'en'
      ? 'Field Notes with BBC Radio in the mountains of the Pacific Northwest'
      : 'رحلة مع فريق BBC Radio بين جبال الشمال الغربي للمحيط الهادئ';
    await headline.fill(longTitle);
    await page.frameLocator('#after').getByText(longTitle, {exact:true}).waitFor();
    for (const width of [320, 390, 1440]) {
      await select('width', String(width));
      for (const state of ['before', 'after']) {
        const label = ['episode-teaser', state, lang, width, revision].join('-');
        const frame = page.frameLocator('#' + state);
        const card = frame.locator('.episode-teaser');
        await frame.locator('html[lang="' + lang + '"] a.episode-teaser__title').waitFor();
        const layout = await card.evaluate(async el => {
          await document.fonts.ready;
          const root = document.documentElement;
          const art = getComputedStyle(el, '::before');
          const a = el.getBoundingClientRect();
          const t = el.querySelector('a.episode-teaser__title').getBoundingClientRect();
          return { width: innerWidth, dir: root.dir, overflow: root.scrollWidth > root.clientWidth,
            start: art.backgroundImage !== 'none' && (root.dir === 'rtl' ? a.right - t.right : t.left - a.left) >= parseFloat(art.width) };
        });
        assert.deepEqual(layout, { width, dir: lang === 'ar' ? 'rtl' : 'ltr', overflow: false, start: true }, label);
        await page.locator('#' + state).screenshot({ path: evidence + '/' + label + '.png' });
      }
    }
  }

  for (const lang of ['en', 'ar']) {
    await select('locale', lang);
    await page.click('#reset');
  }
  await headline.fill('');
  assert.equal(await page.locator('#after').isVisible(), false);
  await headline.fill('<img src=x>');
  await page.frameLocator('#after').getByText('<img src=x>', {exact:true}).waitFor();
  assert.equal(await page.frameLocator('#after').locator('img').count(), 0);
  await page.fill('#destination', '//example.org');
  assert.equal(await page.locator('#after').isVisible(), false);
  await page.click('#reset');
  const originalDuration = await duration.inputValue();
  const before = await title('before').innerText();
  const edited = 'عنوان تجريبي';
  await headline.fill(edited);
  assert.equal(await title('after').innerText(), edited);
  assert.equal(await title('before').innerText(), before);
  await duration.fill('');
  const text = await page.frameLocator('#after').locator('.episode-teaser').innerText();
  assert.ok(originalDuration && !text.includes(originalDuration));
  assert.doesNotMatch(text, /[·•|]\s*$/m);
  await select('locale', 'en');
  assert.equal(await headline.inputValue(), defaults.en);
  assert.equal(await title('after').innerText(), defaults.en);
  await select('locale', 'ar');
  assert.equal(await headline.inputValue(), edited);
  await page.click('#reset');
  assert.equal(await title('after').innerText(), defaults.ar);
  assert.equal(await duration.inputValue(), originalDuration);
} finally {
  await browser.close();
}

