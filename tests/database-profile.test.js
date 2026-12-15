import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Blob as NativeBlob } from 'node:buffer';
import { DatabaseService } from '../src/services/DatabaseService.js';
import { ProfileRepository } from '../src/repositories/ProfileRepository.js';
import { TimeCalculationService } from '../src/services/TimeCalculationService.js';

let database; let profiles;
beforeEach(async () => { database = new DatabaseService(); await database.open(); await Promise.all(['employees', 'workSchedules', 'payrollSettings', 'overtimeEntries', 'appSettings'].map((store) => database.clear(store))); profiles = new ProfileRepository(database); });

const profile = (name = 'Ana') => ({ name, notes: '', workSchedule: { workDays: ['monday'], startTime: '08:00', endTime: '17:00', breakDurationMinutes: 60 }, payrollSettings: { salary: 2500, payrollClosingDay: 20, invalidClosingDayStrategy: 'last-day-of-month', monthlyWorkload: 220 } });

describe('ProfileRepository', () => {
  it('recalcula o automático ao mudar a escala e preserva o divisor histórico', async () => {
    const initial = profile(); initial.payrollSettings = { ...initial.payrollSettings, workloadMode: 'automatic', effectiveFrom: '2026-01-01' };
    const first = await profiles.saveProfileBundle(initial);
    expect(first.payrollSettings.monthlyWorkload).toBe(40);
    const second = await profiles.saveProfileBundle({ ...initial, workSchedule: { ...initial.workSchedule, workDays: ['monday', 'tuesday'], endTime: '17:15' }, payrollSettings: { ...initial.payrollSettings, effectiveFrom: '2026-07-01' } });
    expect(second.payrollSettings.monthlyWorkload).toBe(82.5);
    expect(new TimeCalculationService().getSettingsForDate(second.payrollSettings, '2026-06-01').monthlyWorkload).toBe(40);
    expect(second.payrollSettings.overtimePercent).toBe(65);
    expect(second.payrollSettings.holidayOvertimePercent).toBe(100);
  });
  it('preserva horários individuais e descanso anteriores por vigência', async () => {
    const initial = profile(); initial.workSchedule.workDays = ['monday', 'tuesday']; initial.workSchedule.dailySchedules = { tuesday: { startTime: '09:00', endTime: '17:00', breakDurationMinutes: 60 } }; initial.workSchedule.restDays = ['sunday']; initial.payrollSettings = { ...initial.payrollSettings, workloadMode: 'automatic', effectiveFrom: '2026-01-01' };
    await profiles.saveProfileBundle(initial);
    const updated = await profiles.saveProfileBundle({ ...initial, workSchedule: { ...initial.workSchedule, dailySchedules: { tuesday: { startTime: '10:00', endTime: '16:00', breakDurationMinutes: 30 } }, restDays: ['saturday'] }, payrollSettings: { ...initial.payrollSettings, effectiveFrom: '2026-07-01' } });
    const time = new TimeCalculationService(); const before = time.getSettingsForDate(updated.workSchedule, '2026-06-01');
    expect(before.dailySchedules.tuesday.startTime).toBe('09:00'); expect(before.restDays).toEqual(['sunday']);
    expect(updated.workSchedule.dailySchedules.tuesday.startTime).toBe('10:00'); expect(updated.workSchedule.restDays).toEqual(['saturday']);
    expect(time.getSettingsForDate(updated.payrollSettings, '2026-06-01').monthlyWorkload).toBe(75); expect(updated.payrollSettings.monthlyWorkload).toBe(67.5);
  });
  it('cria e atualiza apenas um perfil principal', async () => { const first = await profiles.saveProfileBundle(profile()); const second = await profiles.saveProfileBundle(profile('Ana Souza')); expect(second.employee.id).toBe(first.employee.id); expect((await database.getAll('employees')).length).toBe(1); expect((await profiles.loadPrimary()).employee.name).toBe('Ana Souza'); });
  it('preserva o avatar quando apenas dados textuais mudam', async () => { await profiles.saveProfileBundle({ ...profile(), avatar: new Blob(['imagem'], { type: 'image/webp' }) }); await profiles.saveProfileBundle(profile('Ana Lima')); expect((await profiles.loadPrimary()).employee.avatar).toBeTruthy(); });
  it('mantém bytes de avatar legado ao salvar dados do perfil', async () => {
    vi.stubGlobal('Blob', NativeBlob);
    try {
      const saved = await profiles.saveProfileBundle(profile());
      await database.update('employees', { ...saved.employee, avatar: new NativeBlob(['imagem'], { type: 'image/png' }) });
      await profiles.saveProfileBundle(profile('Ana Lima'));
      const avatar = (await profiles.loadPrimary()).employee.avatar;
      expect(avatar.format).toBe('avatar-arraybuffer-v1'); expect(new TextDecoder().decode(avatar.data)).toBe('imagem');
    } finally { vi.unstubAllGlobals(); }
  });
  it('preserva os dados anteriores quando a transação falha', async () => { await profiles.saveProfileBundle(profile()); await expect(profiles.saveProfileBundle({ ...profile('Nome novo'), workSchedule: { ...profile().workSchedule, workDays: [] } })).rejects.toThrow(); expect((await profiles.loadPrimary()).employee.name).toBe('Ana'); });
  it('consulta por índice e rejeita store inexistente', async () => { const result = await profiles.saveProfileBundle(profile()); expect(await database.getByIndex('payrollSettings', 'employeeId', result.employee.id)).toHaveLength(1); await expect(database.getAll('unknown')).rejects.toThrow(); });
  it('preserva salários e escala por vigência após mudança e edição textual', async () => {
    const initial = profile(); initial.payrollSettings.effectiveFrom = '2026-01-01';
    await profiles.saveProfileBundle(initial);
    const changed = { ...initial, workSchedule: { ...initial.workSchedule, workDays: ['sunday', 'monday'] }, payrollSettings: { ...initial.payrollSettings, salary: 3000, weeklyHours: 40, weeklyMinutes: 30, effectiveFrom: '2026-07-01' } };
    await profiles.saveProfileBundle(changed);
    await profiles.saveProfileBundle({ ...changed, name: 'Ana Maria', payrollSettings: { ...changed.payrollSettings, effectiveFrom: '2026-08-01' } });
    const { payrollSettings, workSchedule } = await profiles.loadPrimary(); const time = new TimeCalculationService();
    expect(payrollSettings.effectiveFrom).toBe('2026-07-01');
    expect(time.getSettingsForDate(payrollSettings, '2026-06-01').salary).toBe(2500);
    expect(time.getSettingsForDate(payrollSettings, '2026-07-01').salary).toBe(3000);
    expect(time.getOvertimeMultiplier('2026-06-07', workSchedule, payrollSettings)).toBe(2);
    expect(time.getOvertimeMultiplier('2026-07-05', workSchedule, payrollSettings)).toBe(1.65);
  });
  it('preserva a vigência anterior dos feriados locais', async () => {
    const initial = profile(); initial.payrollSettings.effectiveFrom = '2026-01-01'; initial.payrollSettings.stateHolidays = ['07-09'];
    await profiles.saveProfileBundle(initial);
    await profiles.saveProfileBundle({ ...initial, payrollSettings: { ...initial.payrollSettings, stateHolidays: [], municipalHolidays: ['06-13'], effectiveFrom: '2026-07-01' } });
    const { payrollSettings } = await profiles.loadPrimary(); const time = new TimeCalculationService();
    expect(time.getSettingsForDate(payrollSettings, '2026-06-01').stateHolidays).toEqual(['07-09']);
    expect(time.getSettingsForDate(payrollSettings, '2026-07-01').municipalHolidays).toEqual(['06-13']);
  });
});
