import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DayController } from '../src/controllers/DayController.js';
import { OvertimeEntry, calculateDurationMinutes } from '../src/models/OvertimeEntry.js';
import { OvertimeEntryRepository } from '../src/repositories/OvertimeEntryRepository.js';
import { DatabaseService } from '../src/services/DatabaseService.js';
import { PayrollPeriodService } from '../src/services/PayrollPeriodService.js';
import { PayrollClosureService } from '../src/services/PayrollClosureService.js';

describe('OvertimeEntry', () => {
  const valid = { employeeId: 'employee-1', date: '2026-07-15', startTime: '14:20', endTime: '18:00' };
  it('calcula e salva a duração', () => { expect(calculateDurationMinutes('14:20', '18:00')).toBe(220); expect(new OvertimeEntry(valid).durationMinutes).toBe(220); });
  it('aceita virada de dia e rejeita horários inválidos', () => { expect(new OvertimeEntry({ ...valid, startTime: '22:00', endTime: '02:00' }).durationMinutes).toBe(240); expect(() => new OvertimeEntry({ ...valid, startTime: '14:00', endTime: '14:00' })).toThrow('diferente'); });
});

describe('OvertimeEntryRepository', () => {
  let database; let repository;
  beforeEach(async () => { database = new DatabaseService(); await database.open(); await database.clear('overtimeEntries'); repository = new OvertimeEntryRepository(database); });
  it('busca por mês e aplica soft delete', async () => { const entry = new OvertimeEntry({ employeeId: 'employee-1', date: '2026-07-15', startTime: '14:20', endTime: '16:00' }); await repository.create(entry); expect(await repository.findByMonth('employee-1', 7, 2026)).toHaveLength(1); await repository.delete(entry); expect(await repository.findByDate('employee-1', '2026-07-15')).toHaveLength(0); });
  it('impede gravações simultâneas sobrepostas na mesma transação', async () => {
    const data = { employeeId: 'employee-1', date: '2026-07-15', startTime: '14:20', endTime: '16:00' };
    const dates = ['2026-07-14', '2026-07-15', '2026-07-16'];
    const result = await Promise.allSettled([repository.saveIfNoOverlap(new OvertimeEntry(data), dates), repository.saveIfNoOverlap(new OvertimeEntry(data), dates)]);
    expect(result.filter((item) => item.status === 'fulfilled')).toHaveLength(1); expect(result.filter((item) => item.status === 'rejected')).toHaveLength(1);
    expect(await repository.findByDate('employee-1', data.date)).toHaveLength(1);
  });
});

describe('DayController', () => {
  const createController = () => {
    const entries = []; const repository = { findByDate: vi.fn(async () => entries.filter((entry) => entry.status === 'active')), findByMonth: vi.fn(async () => entries.filter((entry) => entry.status === 'active')), findAll: vi.fn(async () => entries.filter((entry) => entry.status === 'active')), create: vi.fn(async (entry) => entries.push(entry.toObject())), update: vi.fn(async (entry) => { const index = entries.findIndex((item) => item.id === entry.id); entries[index] = entry.toObject(); }), delete: vi.fn(async (entry) => { const index = entries.findIndex((item) => item.id === entry.id); entries[index] = new OvertimeEntry(entries[index]).softDelete().toObject(); }) };
    const state = { selectedDate: '2026-07-15', employee: { id: 'employee-1' }, payrollSettings: { salary: 2200, monthlyWorkload: 220 }, workSchedule: { workDays: ['monday', 'tuesday', 'wednesday', 'thursday', 'friday'], startTime: '06:00', endTime: '14:20' } }; const view = { renderLoading: vi.fn(), render: vi.fn(), updateDurationPreview: vi.fn() }; return { controller: new DayController({ state, dateService: {}, entryRepository: repository }), repository, view };
  };
  it('salva apenas horas fora da jornada e edita lançamento', async () => { const { controller, repository, view } = createController(); await controller.open(view, vi.fn()); controller.openCreateForm(); await controller.save({ startTime: '14:20', endTime: '18:00', notes: '' }); expect(repository.create).toHaveBeenCalled(); const saved = repository.create.mock.calls[0][0].toObject(); controller.openEditForm(saved); await controller.save({ startTime: '14:30', endTime: '18:00', notes: '' }); expect(repository.update).toHaveBeenCalled(); });
  it('exclui logicamente após confirmação', async () => { const { controller, repository, view } = createController(); await controller.open(view, vi.fn()); controller.openCreateForm(); await controller.save({ startTime: '14:20', endTime: '15:00', notes: '' }); vi.stubGlobal('confirm', vi.fn(() => true)); await controller.delete(repository.create.mock.calls[0][0].toObject()); expect(repository.delete).toHaveBeenCalled(); vi.unstubAllGlobals(); });
  it('classifica separadamente horas dentro e fora da jornada', async () => { const { controller, repository, view } = createController(); await controller.open(view, vi.fn()); controller.updateDurationPreview('22:00', '02:00'); expect(view.updateDurationPreview).toHaveBeenCalledWith(expect.objectContaining({ text: expect.stringContaining('adicional de 65%'), isError: false })); controller.openCreateForm(); await controller.save({ startTime: '13:00', endTime: '15:00', notes: '' }); expect(repository.create).toHaveBeenCalled(); expect(view.render).toHaveBeenLastCalledWith(expect.objectContaining({ normalMinutes: 80, minutes65: 40 }), expect.any(Object)); });
  it('bloqueia sobreposição fora da jornada e permite trocar para dia anterior', async () => { const { controller, repository, view } = createController(); await controller.open(view, vi.fn()); controller.openCreateForm(); await controller.save({ startTime: '14:20', endTime: '16:00', notes: '' }); controller.openCreateForm(); await controller.save({ startTime: '15:00', endTime: '17:00', notes: '' }); expect(repository.create).toHaveBeenCalledTimes(1); controller.selectDate('2026-07-14'); await Promise.resolve(); expect(repository.findByDate).toHaveBeenLastCalledWith('employee-1', '2026-07-14'); });
  it('preserva os campos ao falhar a gravação', async () => {
    const { controller, repository, view } = createController(); await controller.open(view, vi.fn()); controller.openCreateForm();
    repository.create.mockRejectedValueOnce(new Error('Banco indisponível'));
    const data = { startTime: '14:20', endTime: '15:20', notes: 'não perder' }; await controller.save(data);
    expect(view.render).toHaveBeenLastCalledWith(expect.objectContaining({ formDraft: data, message: 'Banco indisponível' }), expect.any(Object));
  });
  it('recarrega totais do ciclo após salvar e excluir', async () => {
    const { controller, repository, view } = createController(); await controller.open(view, vi.fn(), { alwaysShowForm: true });
    await controller.save({ startTime: '14:20', endTime: '15:20', notes: '' });
    expect(view.render).toHaveBeenLastCalledWith(expect.objectContaining({ monthlyTotals: expect.objectContaining({ totalMinutes: 60 }) }), expect.any(Object));
    vi.stubGlobal('confirm', vi.fn(() => true)); await controller.delete(repository.create.mock.calls[0][0].toObject());
    expect(view.render).toHaveBeenLastCalledWith(expect.objectContaining({ monthlyTotals: expect.objectContaining({ totalMinutes: 0 }) }), expect.any(Object)); vi.unstubAllGlobals();
  });
  it('reabre folha somente após confirmação e preserva o fechamento anterior', async () => {
    const { controller, view } = createController(); const snapshots = [{ id: 'employee-1:2026-07-20', employeeId: 'employee-1', startDate: '2026-06-21', endDate: '2026-07-20', totalPay: 123 }];
    controller.state.payrollSettings.payrollClosingDay = 20; controller.dateService.now = () => new Date(2026, 7, 1); controller.payrollPeriodService = new PayrollPeriodService(); controller.payrollClosureService = new PayrollClosureService();
    controller.closureRepository = { findAll: vi.fn(async () => snapshots), save: vi.fn(async (value) => { snapshots[0] = value; }) };
    await controller.open(view, vi.fn()); expect(controller.isClosed).toBe(true);
    vi.stubGlobal('confirm', vi.fn(() => false)); await controller.reopenPeriod(); expect(controller.closureRepository.save).not.toHaveBeenCalled();
    window.confirm.mockReturnValue(true); await controller.reopenPeriod();
    expect(controller.isClosed).toBe(false); expect(snapshots[0]).toMatchObject({ status: 'reopened', totalPay: 123 });
    vi.unstubAllGlobals();
  });
});
