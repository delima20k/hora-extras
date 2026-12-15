import { expect, test } from '@playwright/test';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, resolve } from 'node:path';

test('atualização, limpeza de cache e reabertura offline preservam IndexedDB', async ({ page, context }) => {
  const root = resolve('dist');
  const types = { '.js': 'text/javascript', '.css': 'text/css', '.html': 'text/html', '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.svg': 'image/svg+xml' };
  const server = createServer(async (req, res) => {
    try {
      const pathname = new URL(req.url, 'http://localhost').pathname;
      const path = resolve(root, pathname === '/' ? 'index.html' : pathname.slice(1));
      if (!path.startsWith(`${root}/`)) throw new Error('invalid path');
      const contents = await readFile(path);
      res.writeHead(200, { 'Content-Type': types[extname(path)] || 'application/octet-stream', 'Cache-Control': 'no-store' }); res.end(contents);
    } catch { res.writeHead(404); res.end(); }
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  let listening = true;
  try {
  await page.goto(`http://127.0.0.1:${server.address().port}/`);
  await expect.poll(() => page.evaluate(() => navigator.serviceWorker?.ready.then(() => true))).toBe(true);
  await page.evaluate(async () => {
    const db = await new Promise((resolve, reject) => { const r = indexedDB.open('controle-horas-extras'); r.onsuccess = () => resolve(r.result); r.onerror = () => reject(r.error); });
    await new Promise((resolve, reject) => { const tx = db.transaction('appSettings', 'readwrite'); tx.objectStore('appSettings').put({ key: 'test-isolated', value: 'preservado' }); tx.oncomplete = resolve; tx.onerror = () => reject(tx.error); }); db.close();
    await (await navigator.serviceWorker.ready).update();
    await Promise.all((await caches.keys()).map((key) => caches.delete(key)));
  });
  await page.reload();
  await expect(page.locator('#app')).toBeVisible();
  const persisted = await page.evaluate(async () => {
    const db = await new Promise((resolve, reject) => { const r = indexedDB.open('controle-horas-extras'); r.onsuccess = () => resolve(r.result); r.onerror = () => reject(r.error); });
    const value = await new Promise((resolve, reject) => { const r = db.transaction('appSettings').objectStore('appSettings').get('test-isolated'); r.onsuccess = () => resolve(r.result); r.onerror = () => reject(r.error); }); db.close(); return value?.value;
  });
  expect(persisted).toBe('preservado');
  // First navigation after deleting the shell cache must complete before going offline.
  await page.waitForLoadState('networkidle');
  // Disconnect the server itself: the Service Worker still receives the navigation
  // and must serve the cached shell when its fetch encounters a real network error.
  await new Promise((resolve) => { server.close(resolve); server.closeAllConnections(); }); listening = false;
  await page.reload();
  await expect(page.locator('#app')).toBeVisible();
  expect(await page.evaluate(() => fetch(`/not-cached-${Date.now()}`).then(() => false, () => true))).toBe(true);
  expect(await page.evaluate(async () => { const db = await new Promise((resolve, reject) => { const r = indexedDB.open('controle-horas-extras'); r.onsuccess = () => resolve(r.result); r.onerror = () => reject(r.error); }); const value = await new Promise((resolve, reject) => { const r = db.transaction('appSettings').objectStore('appSettings').get('test-isolated'); r.onsuccess = () => resolve(r.result); r.onerror = () => reject(r.error); }); db.close(); return value?.value; })).toBe('preservado');
  } finally { if (listening) await new Promise((resolve) => { server.close(resolve); server.closeAllConnections(); }); }
});
