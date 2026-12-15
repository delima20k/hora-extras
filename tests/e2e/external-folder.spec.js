import { expect, test } from '@playwright/test';

test('cópia automática pela interface e restauração após apagar dados isolados', async ({ page, context, browserName }) => {
  test.skip(browserName !== 'chromium', 'Seleção de pasta simulada para a API disponibilizada pelo Chromium.');
  await page.addInitScript(() => {
    window.showDirectoryPicker = async () => {
      const directory = await navigator.storage.getDirectory();
      const prototype = Object.getPrototypeOf(directory);
      Object.defineProperty(prototype, 'queryPermission', { configurable: true, value: async () => 'granted' });
      Object.defineProperty(prototype, 'requestPermission', { configurable: true, value: async () => 'granted' });
      return directory;
    };
  });
  await page.goto('/#profile');
  await page.locator('#name').fill('Backup automático'); await page.locator('#salary').fill('3000'); await page.locator('#payroll-closing-day').fill('31');
  await page.locator('#start-time').fill('08:00'); await page.locator('#end-time').fill('17:00'); await page.locator('#break-duration').fill('60'); await page.locator('#day-monday').check();
  await page.getByRole('button', { name: 'Salvar perfil' }).click(); await expect(page.locator('#app')).toContainText('Backup automático');
  await page.goto('/#profile'); await page.getByRole('button', { name: 'Selecionar pasta de backup' }).click(); await expect(page.locator('#external-backup-status')).toContainText('criada');
  await page.goto('/#today'); await page.locator('#overtime-start').fill('19:00'); await page.locator('#overtime-end').fill('20:00'); await page.getByRole('button', { name: 'Salvar lançamento' }).click(); await expect(page.locator('.day-message')).toContainText('salva');
  const readSnapshot = () => page.evaluate(async () => { const root = await navigator.storage.getDirectory(); for await (const [name, handle] of root.entries()) { if (!name.endsWith('.json')) continue; try { const contents = await (await handle.getFile()).text(); const backup = JSON.parse(contents); if (backup.data.overtimeEntries.length) return contents; } catch { /* A copy may still be writing. */ } } return null; });
  await expect.poll(readSnapshot).not.toBeNull(); const snapshot = await readSnapshot();
  const client = await context.newCDPSession(page); await client.send('Storage.clearDataForOrigin', { origin: new URL(page.url()).origin, storageTypes: 'all' }); await page.goto('/#profile');
  await page.locator('#restore-backup').setInputFiles({ name: 'backup.json', mimeType: 'application/json', buffer: Buffer.from(snapshot) }); await expect(page.locator('#profile-status')).toContainText('restaurado');
  await page.goto('/#today'); await expect(page.locator('.overtime-entry')).toHaveCount(1); await expect(page.locator('.overtime-entry')).toContainText('19:00');
});
