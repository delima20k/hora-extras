import { expect, test } from '@playwright/test';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, resolve } from 'node:path';

test('duas versões reais do Service Worker preservam registros na ativação', async ({ context }) => {
  const root = resolve('dist'); let version = 'v5';
  const mime = { '.js': 'text/javascript', '.css': 'text/css', '.html': 'text/html', '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.svg': 'image/svg+xml' };
  const server = createServer(async (req, res) => {
    try {
      const pathname = new URL(req.url, 'http://localhost').pathname;
      const name = pathname === '/' ? 'index.html' : pathname.slice(1);
      const path = resolve(join(root, name));
      if (!path.startsWith(`${root}/`)) throw new Error('invalid path');
      let contents = await readFile(path);
      if (name === 'sw.js') contents = Buffer.from(contents.toString().replace('horas-extras-v5', `horas-extras-${version}`));
      res.writeHead(200, { 'Content-Type': mime[extname(name)] || 'application/octet-stream', 'Cache-Control': 'no-store' }); res.end(contents);
    } catch { res.writeHead(404); res.end(); }
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  try {
    const url = `http://127.0.0.1:${server.address().port}/`;
    const first = await context.newPage(); await first.goto(url);
    await first.evaluate(() => navigator.serviceWorker.ready);
    await first.evaluate(async () => {
      const db = await new Promise((resolve, reject) => { const r = indexedDB.open('controle-horas-extras'); r.onsuccess = () => resolve(r.result); r.onerror = () => reject(r.error); });
      await new Promise((resolve, reject) => { const tx = db.transaction(['employees', 'appSettings'], 'readwrite'); tx.objectStore('employees').put({ id: 'upgrade-test', name: 'Fictício' }); tx.objectStore('appSettings').put({ key: 'upgrade-test', value: 'configuração' }); tx.oncomplete = resolve; tx.onerror = () => reject(tx.error); }); db.close();
    });
    version = 'v6';
    await first.evaluate(async () => { const registration = await navigator.serviceWorker.ready; await registration.update(); });
    await expect.poll(() => first.evaluate(async () => Boolean((await navigator.serviceWorker.getRegistration())?.waiting))).toBe(true);
    expect(await first.evaluate(() => caches.keys())).toContain('horas-extras-v5');
    await first.close();
    const second = await context.newPage(); await second.goto(url);
    await expect.poll(() => second.evaluate(() => caches.keys())).toContain('horas-extras-v6');
    await expect.poll(() => second.evaluate(() => caches.keys())).not.toContain('horas-extras-v5');
    const records = await second.evaluate(async () => {
      const db = await new Promise((resolve, reject) => { const r = indexedDB.open('controle-horas-extras'); r.onsuccess = () => resolve(r.result); r.onerror = () => reject(r.error); });
      const tx = db.transaction(['employees', 'appSettings']);
      const get = (store, key) => new Promise((resolve, reject) => { const r = tx.objectStore(store).get(key); r.onsuccess = () => resolve(r.result); r.onerror = () => reject(r.error); });
      const result = await Promise.all([get('employees', 'upgrade-test'), get('appSettings', 'upgrade-test')]); db.close(); return result;
    });
    expect(records).toEqual([{ id: 'upgrade-test', name: 'Fictício' }, { key: 'upgrade-test', value: 'configuração' }]);
    await second.close();
  } finally { await new Promise((resolve) => server.close(resolve)); }
});

test('exporta e restaura backup pelo aplicativo após apagar dados isolados', async ({ page }) => {
  await page.goto('/#profile');
  await page.locator('#name').fill('Pessoa fictícia'); await page.locator('#salary').fill('3000');
  await page.locator('#payroll-closing-day').fill('20'); await page.locator('#start-time').fill('08:00'); await page.locator('#end-time').fill('17:00'); await page.locator('#break-duration').fill('0'); await page.locator('#day-monday').check();
  await page.locator('#avatar').setInputFiles('public/icons/icon-192.png');
  await expect(page.locator('#profile-status')).toContainText('Imagem pronta para salvar.');
  await page.getByRole('button', { name: 'Salvar perfil' }).click();
  await expect(page.locator('#app')).toContainText('Pessoa fictícia'); await page.goto('/#profile');
  await page.evaluate(async () => {
    const db = await new Promise((resolve, reject) => { const r = indexedDB.open('controle-horas-extras'); r.onsuccess = () => resolve(r.result); r.onerror = () => reject(r.error); });
    await new Promise((resolve, reject) => { const tx = db.transaction(['employees', 'overtimeEntries'], 'readwrite'); const r = tx.objectStore('employees').getAll(); r.onsuccess = () => { try { const employee = r.result[0]; tx.objectStore('overtimeEntries').put({ id: 'teste-registro', employeeId: employee.id, date: '2026-01-02', startTime: '18:00', endTime: '19:00', durationMinutes: 60, status: 'active', paymentStatus: 'pending', notes: 'Fictício' }); } catch (error) { reject(error); } }; tx.oncomplete = resolve; tx.onerror = (event) => reject(event.target.error || tx.error || new Error('Falha ao preparar dados.')); tx.onabort = () => reject(tx.error || new Error('Transação abortada.')); }); db.close();
  });
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Fazer backup' }).click()]);
  const contents = await readFile(await download.path()); const snapshot = JSON.parse(contents.toString());
  expect(snapshot.data.overtimeEntries.some((entry) => entry.id === 'teste-registro')).toBe(true);
  await page.goto('/default-avatar.svg');
  await page.evaluate(async () => { localStorage.clear(); await Promise.all((await caches.keys()).map((key) => caches.delete(key))); await new Promise((resolve, reject) => { const request = indexedDB.deleteDatabase('controle-horas-extras'); request.onsuccess = resolve; request.onerror = () => reject(request.error); request.onblocked = () => reject(new Error('Banco em uso')); }); });
  await page.goto('/#profile');
  await page.locator('#restore-backup').setInputFiles({ name: 'backup.json', mimeType: 'application/json', buffer: contents });
  await expect(page.locator('#profile-status')).toContainText('restaurado(s)');
  const collections = await page.evaluate(async (names) => {
    const db = await new Promise((resolve, reject) => { const r = indexedDB.open('controle-horas-extras'); r.onsuccess = () => resolve(r.result); r.onerror = () => reject(r.error); });
    const tx = db.transaction(names); const result = {};
    await Promise.all(names.map((name) => new Promise((resolve, reject) => { const r = tx.objectStore(name).getAll(); r.onsuccess = () => { result[name] = r.result; resolve(); }; r.onerror = () => reject(r.error); })));
    db.close();
    for (const record of result.employees) if (record.avatar?.format === 'avatar-arraybuffer-v1') { const bytes = new Uint8Array(record.avatar.data); record.avatar = { __backupBlob: true, type: record.avatar.type, data: btoa(Array.from(bytes, (byte) => String.fromCharCode(byte)).join('')) }; }
    return result;
  }, Object.keys(snapshot.data));
  expect(collections).toEqual(snapshot.data);
  await page.reload(); await expect(page.locator('#name')).toHaveValue('Pessoa fictícia');
  const restored = await page.evaluate(async () => { const db = await new Promise((resolve, reject) => { const r = indexedDB.open('controle-horas-extras'); r.onsuccess = () => resolve(r.result); r.onerror = () => reject(r.error); }); const result = await new Promise((resolve, reject) => { const r = db.transaction('overtimeEntries').objectStore('overtimeEntries').get('teste-registro'); r.onsuccess = () => resolve(r.result); r.onerror = () => reject(r.error); }); db.close(); return result; });
  expect(restored.notes).toBe('Fictício');
});
