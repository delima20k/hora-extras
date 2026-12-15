import { describe, expect, it, vi } from 'vitest';
import { TotalController } from '../src/controllers/TotalController.js';

describe('TotalController', () => {
  it('separa valores pendentes e recebidos no relatorio mensal', async () => {
    const state = { employee: { id: 'employee-1' }, payrollSettings: { salary: 2200, monthlyWorkload: 220, payrollClosingDay: 20, invalidClosingDayStrategy: 'last-day-of-month' } };
    const entryRepository = { findAll: vi.fn(async () => [
      { date: '2026-07-10', durationMinutes: 120, status: 'active' },
      { date: '2026-07-10', durationMinutes: 30, status: 'active', paymentStatus: 'received' },
      { date: '2026-07-11', durationMinutes: 60, status: 'active' }
    ]) };
    const view = { container: document.createElement('main'), renderLoading: vi.fn(), render: vi.fn() };
    const controller = new TotalController({ state, entryRepository });

    await controller.open(view);

    expect(entryRepository.findAll).toHaveBeenCalledWith('employee-1');
    const report = view.render.mock.calls[0][2];
    expect(view.render).toHaveBeenCalledWith(expect.anything(), state, expect.objectContaining({
      total: expect.objectContaining({ totalMinutes: 210, minutes65: 210, minutes100: 0, totalPay: 57.75 }),
      pending: expect.objectContaining({ totalMinutes: 180, totalPay: 49.5 }),
      received: expect.objectContaining({ totalMinutes: 30, totalPay: 8.25 }),
      months: expect.arrayContaining([expect.objectContaining({ key: '2026-07' })])
    }), expect.anything());
    expect(report.months).toHaveLength(1);
    expect(report.months[0].rows.map((row) => row.date)).toEqual(['2026-07-10', '2026-07-10', '2026-07-11']);
  });
  it('não exclui lançamento que toca uma folha fechada', async () => {
    const entry = { id: '1', employeeId: 'e', status: 'active', date: '2026-07-20', startTime: '23:00', endTime: '01:00' };
    const state = { employee: { id: 'e' }, payrollSettings: { salary: 2200, monthlyWorkload: 220, payrollClosingDay: 20 } };
    const entryRepository = { findById: vi.fn(async () => entry), delete: vi.fn() };
    const controller = new TotalController({ state, entryRepository, dateService: { now: () => new Date(2026, 6, 21) } });
    controller.view = { renderMessage: vi.fn() }; vi.spyOn(window, 'confirm').mockReturnValue(true);
    await controller.deleteEntry(entry);
    expect(entryRepository.delete).not.toHaveBeenCalled(); expect(controller.view.renderMessage).toHaveBeenCalledWith(expect.stringContaining('folha fechada'));
    vi.restoreAllMocks();
  });
});
