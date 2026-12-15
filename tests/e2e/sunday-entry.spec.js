import { expect, test } from '@playwright/test';

test('escala noturna atravessa a meia-noite e aceita outro horário diurno', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-07-21T15:00:00-03:00')); await page.goto('/#profile');
  await page.locator('#name').fill('Escala alternada'); await page.locator('#salary').fill('3000'); await page.locator('#payroll-closing-day').fill('31');
  await page.locator('#start-time').fill('22:00'); await page.locator('#end-time').fill('06:00'); await page.locator('#break-duration').fill('60');
  await page.locator('#day-monday').check(); await page.locator('#day-tuesday').check(); await page.getByText('Horários diferentes por dia (opcional)').click();
  await page.locator('#schedule-tuesday-start').fill('08:00'); await page.locator('#schedule-tuesday-end').fill('16:00'); await page.locator('#schedule-tuesday-break').fill('60');
  await page.locator('#effective-from').fill('2026-07-01'); await page.getByRole('button', { name: 'Salvar perfil' }).click(); await expect(page.locator('#app')).toContainText('Escala alternada');
  await page.locator('#overtime-date').fill('2026-07-20'); await page.locator('#overtime-start').fill('21:00'); await page.locator('#overtime-end').fill('07:00'); await page.locator('#overtime-break-start').fill('01:00'); await page.locator('#overtime-break-end').fill('02:00'); await page.getByRole('button', { name: 'Salvar lançamento' }).click();
  await expect(page.locator('.day-message')).toContainText('salva'); await expect(page.locator('.overtime-summary')).toContainText('Jornada normal: 7h00'); await expect(page.locator('.overtime-summary')).toContainText('Dias normais: 2h00');
  await page.locator('#overtime-date').fill('2026-07-21'); await page.locator('#overtime-start').fill('08:00'); await page.locator('#overtime-end').fill('16:00'); await page.locator('#overtime-break-start').fill('12:00'); await page.locator('#overtime-break-end').fill('13:00'); await page.getByRole('button', { name: 'Salvar lançamento' }).click();
  await expect(page.locator('.day-message')).toContainText('salva'); await expect(page.locator('.overtime-summary')).toContainText('Jornada normal: 7h00'); await expect(page.locator('.overtime-summary')).toContainText('Dias normais: 0h00');
});

test('antecipação, jornada, prorrogação noturna, sábado e domingo são classificados por data', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-07-26T15:00:00-03:00')); await page.goto('/#profile');
  await page.locator('#name').fill('Escala de referência'); await page.locator('#salary').fill('3000'); await page.locator('#payroll-closing-day').fill('31');
  await page.locator('#start-time').fill('14:00'); await page.locator('#end-time').fill('22:40'); await page.locator('#break-duration').fill('60');
  for (const day of ['monday', 'tuesday', 'wednesday', 'thursday', 'friday']) await page.locator(`#day-${day}`).check();
  await page.locator('#effective-from').fill('2026-07-01'); await page.getByRole('button', { name: 'Salvar perfil' }).click(); await expect(page.locator('#app')).toContainText('Escala de referência');
  const save = async (start, end, pauseStart = '', pauseEnd = '') => { await page.locator('#overtime-start').fill(start); await page.locator('#overtime-end').fill(end); if (pauseStart) { await page.locator('#overtime-break-start').fill(pauseStart); await page.locator('#overtime-break-end').fill(pauseEnd); } await page.getByRole('button', { name: 'Salvar lançamento' }).click(); await expect(page.locator('.day-message')).toContainText('salva'); };
  await page.locator('#overtime-date').fill('2026-07-20'); await save('10:00', '14:00'); await save('14:00', '22:40', '18:00', '19:00'); await save('22:40', '23:40');
  await expect(page.locator('.overtime-summary')).toContainText('Jornada normal: 7h40'); await expect(page.locator('.overtime-summary')).toContainText('Dias normais: 5h00'); await expect(page.locator('.overtime-summary')).toContainText('noturno');
  await page.locator('#overtime-date').fill('2026-07-25'); await save('09:00', '11:00'); await expect(page.locator('.overtime-summary')).toContainText('Dias normais: 2h00');
  await page.locator('#overtime-date').fill('2026-07-26'); await save('06:00', '18:00', '12:00', '13:00'); await expect(page.locator('.overtime-summary')).toContainText('Descanso/feriado: 11h00');
});

test('folha passada exige confirmação para reabrir e mantém a decisão após recarregar', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-07-20T15:00:00-03:00')); await page.goto('/#profile');
  await page.locator('#name').fill('Teste de reabertura'); await page.locator('#salary').fill('3000'); await page.locator('#payroll-closing-day').fill('10');
  await page.locator('#start-time').fill('14:00'); await page.locator('#end-time').fill('22:40'); await page.locator('#break-duration').fill('60'); await page.locator('#day-monday').check();
  await page.getByRole('button', { name: 'Salvar perfil' }).click(); await expect(page.locator('#app')).toContainText('Teste de reabertura');
  await page.locator('#overtime-date').fill('2026-07-05'); await expect(page.getByText('Folha fechada', { exact: true })).toBeVisible();
  page.once('dialog', (dialog) => dialog.accept()); await page.getByRole('button', { name: 'Reabrir folha' }).click();
  await expect(page.locator('.day-message')).toContainText('reaberta');
  await page.locator('#overtime-start').fill('06:00'); await page.locator('#overtime-end').fill('18:00'); await page.getByRole('button', { name: 'Salvar lançamento' }).click();
  await expect(page.locator('.day-message')).toContainText('salva'); await page.reload();
  await page.locator('#overtime-date').fill('2026-07-05'); await expect(page.locator('.overtime-entry')).toHaveCount(1); await expect(page.getByText('Folha fechada', { exact: true })).toHaveCount(0);
});

test('jornada completa separa horas antecipadas da jornada normal', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-07-20T15:00:00-03:00')); await page.goto('/#profile');
  await page.locator('#name').fill('Jornada completa'); await page.locator('#salary').fill('3000'); await page.locator('#payroll-closing-day').fill('31');
  await page.locator('#start-time').fill('14:00'); await page.locator('#end-time').fill('22:40'); await page.locator('#break-duration').fill('60');
  for (const day of ['monday', 'tuesday', 'wednesday', 'thursday', 'friday']) await page.locator(`#day-${day}`).check();
  await page.getByRole('button', { name: 'Salvar perfil' }).click(); await expect(page.locator('#app')).toContainText('Jornada completa');
  await page.locator('#overtime-start').fill('10:00'); await page.locator('#overtime-end').fill('22:40'); await page.locator('#overtime-break-start').fill('18:00'); await page.locator('#overtime-break-end').fill('19:00');
  await page.getByRole('button', { name: 'Salvar lançamento' }).click();
  await expect(page.locator('.day-message')).toContainText('salva'); await expect(page.locator('.overtime-summary')).toContainText('Jornada normal: 7h40'); await expect(page.locator('.overtime-summary')).toContainText('Dias normais: 4h00');
  await page.reload(); await expect(page.locator('.overtime-summary')).toContainText('Jornada normal: 7h40');
});

test('domingo das 6 às 18 com intervalo é gravado e persiste na reabertura', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-07-19T15:00:00-03:00'));
  await page.goto('/#profile');
  await page.locator('#name').fill('Trabalhador'); await page.locator('#salary').fill('3000'); await page.locator('#payroll-closing-day').fill('31');
  await page.locator('#start-time').fill('14:00'); await page.locator('#end-time').fill('22:40'); await page.locator('#break-duration').fill('60');
  for (const day of ['monday', 'tuesday', 'wednesday', 'thursday', 'friday']) await page.locator(`#day-${day}`).check();
  await page.getByRole('button', { name: 'Salvar perfil' }).click(); await expect(page.locator('#app')).toContainText('Trabalhador');
  await page.locator('#overtime-start').fill('06:00'); await page.locator('#overtime-end').fill('18:00');
  await page.locator('#overtime-break-start').fill('12:00'); await page.locator('#overtime-break-end').fill('13:00');
  await page.getByRole('button', { name: 'Salvar lançamento' }).click();
  await expect(page.locator('.day-message')).toContainText('salva'); await expect(page.locator('.overtime-summary')).toContainText('11h00');
  await expect(page.locator('.overtime-summary')).toContainText('Descanso/feriado: 11h00');
  await page.reload(); await expect(page.locator('.overtime-entry')).toHaveCount(1); await expect(page.locator('.overtime-summary')).toContainText('11h00');
});
