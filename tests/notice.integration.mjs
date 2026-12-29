// Run after npm run build. Set PLAYWRIGHT_MODULE when Playwright is supplied externally.
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { gunzipSync } from 'node:zlib';
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const bundle = await readFile(new URL('../dist/index.global.js', import.meta.url));
const uploads = [];
const server = createServer(async (req, res) => {
  if (req.url.startsWith('/api/replays/')) {
    const buffers = [];
    for await (const data of req) buffers.push(data);
    uploads.push(gunzipSync(Buffer.concat(buffers)).toString());
    res.end('{}');
  } else if (req.url === '/replay.js') {
    res.setHeader('Content-Type', 'text/javascript'); res.end(bundle);
  } else if (req.url === '/start.js') {
    res.setHeader('Content-Type', 'text/javascript');
    res.end(`const scope = {setTag() {}, onBreadcrumb() {}, getUser() {return null;}};
      const options = JSON.parse(new URLSearchParams(location.search).get('o') || '{}');
      window.replay = TraceKitReplay.replayIntegration({sessionSampleRate: 1, flushInterval: 100, ...options});
      window.replay.install({getConfig: () => ({apiKey: 'test-only-key', endpoint: location.origin}), getScope: () => scope, captureException() {return 'error';}});`);
  } else {
    // Styles of the page and a strict CSP must not change the notice. The script runs in the head, before the body exists.
    res.setHeader('Content-Security-Policy', "default-src 'none'; script-src 'self'; connect-src 'self'; worker-src blob:");
    res.setHeader('Content-Type', 'text/html');
    res.end('<!doctype html><head><meta name="viewport" content="width=device-width"><script src="/replay.js"></script><script src="/start.js"></script></head><body><p>Page</p></body>');
  }
});
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
const origin = `http://127.0.0.1:${server.address().port}`;
const browser = await chromium.launch({ headless: true, channel: process.env.PLAYWRIGHT_CHANNEL });
try {
  const open = async (options, page) => {
    page ??= await (await browser.newContext({ viewport: { width: 390, height: 700 } })).newPage();
    await page.goto(`${origin}/?o=${encodeURIComponent(JSON.stringify(options))}`);
    return page;
  };
  const notice = page => page.getByRole('region', { name: /record/i });

  let page = await open({});
  await notice(page).waitFor();
  assert.match(await notice(page).textContent(), /We record this visit/);
  const box = await notice(page).boundingBox();
  assert.ok(box.x >= 0 && box.x + box.width <= 390 && box.y + box.height <= 700, 'the notice fits a phone');
  assert.equal(await notice(page).evaluate(e => getComputedStyle(e).backgroundColor), 'rgb(24, 24, 27)', 'a strict CSP keeps the styles');
  if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT });
  await page.waitForTimeout(400);
  assert.ok(uploads.length > 0, 'the session is recorded');
  assert.ok(!uploads.join('').includes('record this visit'), 'the notice is not in the recording');

  await page.getByRole('button', { name: 'OK' }).click();
  assert.equal(await notice(page).count(), 0, 'the button closes the notice');
  await open({}, page); await page.waitForTimeout(100);
  assert.equal(await notice(page).count(), 0, 'the notice stays closed');

  page = await open({ notice: { text: 'Recorded for support', privacyUrl: '/privacy' } });
  await notice(page).waitFor();
  assert.equal(await page.getByRole('link', { name: 'Privacy policy' }).getAttribute('href'), '/privacy');
  await page.evaluate(() => window.replay.teardown());
  assert.equal(await notice(page).count(), 0, 'teardown removes the notice');

  page = await open({ sessionSampleRate: 0, errorSampleRate: 1 });
  await notice(page).waitFor(); // Buffer mode records too.

  for (const options of [{ notice: false }, { sessionSampleRate: 0 }]) {
    page = await open(options); await page.waitForTimeout(150);
    assert.equal(await notice(page).count(), 0, `no notice: ${JSON.stringify(options)}`);
  }
  console.log('Recording notice: all checks passed');
} finally {
  await browser.close(); server.close();
}
