import { expect, test } from '@playwright/test';

test('permite horários diferentes por dia e preserva a escala ao reabrir', async ({ page }) => {
  await page.goto('/#profile');
  await page.locator('#name').fill('Escala variável'); await page.locator('#salary').fill('3000'); await page.locator('#payroll-closing-day').fill('20');
  await page.locator('#start-time').fill('08:00'); await page.locator('#end-time').fill('17:00'); await page.locator('#break-duration').fill('60');
  await page.locator('#day-monday').check(); await page.locator('#day-tuesday').check(); await page.locator('#rest-sunday').check();
  await page.getByText('Horários diferentes por dia (opcional)').click();
  await page.locator('#schedule-tuesday-start').fill('10:00'); await page.locator('#schedule-tuesday-end').fill('14:30'); await page.locator('#schedule-tuesday-break').fill('30');
  await expect(page.locator('#calculated-weekly')).toHaveText('12h 00min'); await expect(page.locator('#monthly-divisor')).toHaveText('60 horas');
  await page.getByRole('button', { name: 'Salvar perfil' }).click(); await expect(page.locator('#app')).toContainText('Escala variável');
  await page.goto('/#profile'); await page.getByText('Horários diferentes por dia (opcional)').click();
  await expect(page.locator('#rest-sunday')).toBeChecked();
  await expect(page.locator('#schedule-tuesday-start')).toHaveValue('10:00'); await expect(page.locator('#schedule-tuesday-end')).toHaveValue('14:30'); await expect(page.locator('#schedule-tuesday-break')).toHaveValue('30');
});

test('jornada automática exige dados e recalcula a escala normal', async ({ page }) => {
  await page.goto('/#profile');
  await expect(page.locator('#workload-mode')).toHaveValue('automatic');
  await page.locator('#start-time').fill('22:00'); await page.locator('#end-time').fill('06:00');
  await page.locator('#day-monday').check(); await page.locator('#day-tuesday').check();
  await expect(page.locator('#monthly-divisor')).toHaveText('-');
  await page.locator('#break-duration').fill('45');
  await expect(page.locator('#calculated-weekly')).toHaveText('14h 30min');
  await expect(page.locator('#monthly-divisor')).toContainText('72.5');
  await page.locator('#workload-mode').selectOption('42');
  await expect(page.locator('#monthly-divisor')).toContainText('210');
  await page.locator('#workload-mode').selectOption('automatic');
  await expect(page.locator('#monthly-divisor')).toContainText('72.5');
  await page.locator('#name').fill('Pessoa automática'); await page.locator('#salary').fill('3000'); await page.locator('#payroll-closing-day').fill('20');
  await page.getByRole('button', { name: 'Salvar perfil' }).click();
  await expect(page.locator('#app')).toContainText('Pessoa automática');
  await page.goto('/#profile');
  await expect(page.locator('#workload-mode')).toHaveValue('automatic');
  await expect(page.locator('#calculated-weekly')).toHaveText('14h 30min');
  await expect(page.locator('#monthly-divisor')).toContainText('72.5');
});

test('cadastro mostra divisor, jornada e mantém configurações ao reabrir', async ({ page }) => {
  await page.goto('/#profile');
  await page.locator('#name').fill('Pessoa fictícia');
  await page.locator('#salary').fill('4050');
  await page.locator('#payroll-closing-day').fill('20');
  await page.locator('#start-time').fill('08:00');
  await page.locator('#end-time').fill('17:00');
  await page.locator('#day-monday').check();
  await page.locator('#weekly-hours').fill('40');
  await page.locator('#weekly-minutes').fill('30');
  await page.locator('#shift-type').selectOption('mixed');
  await page.locator('#state-holidays').fill('09/07');
  await page.locator('#municipal-holidays').fill('13/06/2026');
  await expect(page.locator('#monthly-divisor')).toContainText('202.5');
  await page.getByRole('button', { name: 'Salvar perfil' }).click();
  await expect(page.locator('#app')).toContainText('Pessoa fictícia', { timeout: 10000 });
  await page.goto('/#profile');
  await expect(page.locator('#weekly-hours')).toHaveValue('40');
  await expect(page.locator('#weekly-minutes')).toHaveValue('30');
  await expect(page.locator('#overtime-additional')).toHaveValue('65');
  await expect(page.locator('#rest-overtime-additional')).toHaveValue('100');
  await expect(page.locator('#state-holidays')).toHaveValue('09/07');
  await expect(page.locator('#municipal-holidays')).toHaveValue('13/06/2026');
});
