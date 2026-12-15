import { expect, test } from '@playwright/test';

test('relatório cresce com lançamentos, preserva dados após limpar cache e exclui apenas o escolhido', async ({ page }) => {
  await page.goto('/#profile');
  await page.locator('#name').fill('Teste da tabela'); await page.locator('#salary').fill('3000'); await page.locator('#payroll-closing-day').fill('31');
  await page.locator('#start-time').fill('08:00'); await page.locator('#end-time').fill('17:00'); await page.locator('#break-duration').fill('60'); await page.locator('#day-monday').check();
  await page.getByRole('button', { name: 'Salvar perfil' }).click(); await expect(page.locator('#app')).toContainText('Teste da tabela');
  await page.goto('/#total'); await expect(page.locator('.monthly-sheet tbody tr')).toHaveCount(0);
  await page.getByRole('button', { name: 'Adicionar hora extra' }).click();
  await page.locator('#overtime-start').fill('19:00'); await page.locator('#overtime-end').fill('20:00'); await page.getByRole('button', { name: 'Salvar lançamento' }).click();
  await expect(page.locator('.day-message')).toContainText('salva');
  await page.locator('#overtime-start').fill('19:30'); await page.locator('#overtime-end').fill('20:30'); await page.locator('#overtime-notes').fill('Manter rascunho'); await page.getByRole('button', { name: 'Salvar lançamento' }).click();
  await expect(page.locator('.day-message')).toContainText('sobrepõe');
  await expect(page.locator('#overtime-start')).toHaveValue('19:30'); await expect(page.locator('#overtime-end')).toHaveValue('20:30'); await expect(page.locator('#overtime-notes')).toHaveValue('Manter rascunho');
  await page.locator('#overtime-start').fill('20:00'); await page.locator('#overtime-end').fill('21:00'); await page.getByRole('button', { name: 'Salvar lançamento' }).click();
  await expect(page.locator('.overtime-entry')).toHaveCount(2);
  await page.locator('.overtime-entry').first().getByRole('button', { name: 'Editar' }).click();
  await page.locator('#overtime-start').fill('18:00'); await page.locator('#overtime-end').fill('19:00'); await page.getByRole('button', { name: 'Salvar lançamento' }).click();
  await expect(page.locator('.day-message')).toContainText('atualizado'); await expect(page.locator('.overtime-entry').first()).toContainText('18:00');
  await page.goto('/#total'); await expect(page.locator('.monthly-sheet tbody tr')).toHaveCount(2);
  await expect(page.locator('.monthly-sheet tbody tr').first()).toContainText('18:00');
  await page.evaluate(async () => { await Promise.all((await caches.keys()).map((key) => caches.delete(key))); }); await page.reload();
  await expect(page.locator('.monthly-sheet tbody tr')).toHaveCount(2);
  page.once('dialog', (dialog) => dialog.accept());
  await page.locator('.monthly-sheet tbody tr').first().getByRole('button', { name: /Excluir/ }).click();
  await expect(page.locator('.monthly-sheet tbody tr')).toHaveCount(1); await expect(page.locator('.monthly-sheet tbody tr')).toContainText('20:00');
  await page.reload(); await expect(page.locator('.monthly-sheet tbody tr')).toHaveCount(1);
});
