import { describe, expect, it } from 'vitest';
import { TimeCalculationService } from '../src/services/TimeCalculationService.js';

const service = new TimeCalculationService();

describe('TimeCalculationService', () => {
  it.each([['00:00', 0], ['01:00', 60], ['06:30', 390], ['14:20', 860], ['23:59', 1439]])('converte %s em %i minutos', (time, minutes) => expect(service.parseTimeToMinutes(time)).toBe(minutes));
  it.each([['14:20', '18:00', 220], ['06:00', '14:20', 500], ['22:00', '02:00', 240], ['23:50', '00:20', 30]])('calcula %s até %s', (start, end, minutes) => expect(service.calculateDuration(start, end)).toBe(minutes));
  it('rejeita horários iguais e formatos inválidos', () => { expect(() => service.calculateDuration('14:00', '14:00')).toThrow('diferente'); expect(() => service.parseTimeToMinutes('24:00')).toThrow('Horário inválido'); });
  it('formata duração e identifica virada de dia', () => { expect(service.formatDuration(220)).toBe('3h40'); expect(service.isNextDay('22:00', '02:00')).toBe(true); });
  it('detecta sobreposição inclusive em dias vizinhos', () => { const overnight = { id: 'yesterday', status: 'active', date: '2026-07-14', startTime: '23:00', endTime: '01:00' }; expect(service.hasOverlap({ id: 'new', status: 'active', date: '2026-07-15', startTime: '00:30', endTime: '01:30' }, [overnight])).toBe(true); });
  it('calcula adicional de 65% em dias úteis e 100% em domingos e feriados', () => {
    expect(service.getOvertimeMultiplier('2026-07-27')).toBe(1.65);
    expect(service.getOvertimeMultiplier('2026-07-26')).toBe(2);
    expect(service.getOvertimeMultiplier('2026-07-09', null, { stateHolidays: ['07-09'] })).toBe(2);
    expect(service.getOvertimeMultiplier('2027-01-25')).toBe(1.65);
    expect(service.getOvertimeMultiplier('2026-02-19', null, { municipalHolidays: ['02-19'] })).toBe(2);
    expect(service.getOvertimeMultiplier('2026-06-13', null, { municipalHolidays: ['06-13'] })).toBe(2);
    expect(service.getOvertimeMultiplier('2026-12-25')).toBe(2);
    expect(service.calculateOvertimePay(60, '2026-07-27', { salary: 2200, monthlyWorkload: 220 })).toBe(16.5);
    expect(service.calculateNightMinutes('21:30', '05:30')).toBe(420);
    expect(service.calculateNightMinutes('22:30', '06:00')).toBe(390);
    expect(service.calculateOvertimePay(60, '2026-07-27', { salary: 2200, monthlyWorkload: 220 }, 60)).toBeCloseTo((60 / 52.5) * 10 * 1.2 * 1.65);
    expect(service.overlapsNormalSchedule('14:20', '18:00', { startTime: '06:00', endTime: '14:20' })).toBe(false);
    expect(service.overlapsNormalSchedule('13:00', '15:00', { startTime: '06:00', endTime: '14:20' })).toBe(true);
    const schedule = { workDays: ['monday', 'tuesday', 'wednesday', 'thursday', 'friday'], startTime: '06:00', endTime: '14:20' };
    expect(service.isNormalWorkday('2026-07-27', schedule)).toBe(true);
    expect(service.isNormalWorkday('2026-07-25', schedule)).toBe(false);
    expect(service.isNormalWorkday('2026-12-25', schedule)).toBe(false);
  });
  it('calcula divisor contratual sem arredondar e aplica a hora noturna urbana desde 22h', () => {
    expect(service.getMonthlyDivisor({ weeklyHours: 40, weeklyMinutes: 0 })).toBe(200);
    expect(service.getMonthlyDivisor({ weeklyHours: 42, weeklyMinutes: 0 })).toBe(210);
    expect(service.getMonthlyDivisor({ weeklyHours: 44, weeklyMinutes: 0 })).toBe(220);
    expect(service.getMonthlyDivisor({ weeklyHours: 41, weeklyMinutes: 0 })).toBe(205);
    expect(service.getMonthlyDivisor({ weeklyHours: 43, weeklyMinutes: 0 })).toBe(215);
    expect(service.getMonthlyDivisor({ weeklyHours: 40, weeklyMinutes: 30 })).toBe(202.5);
    expect(service.getMonthlyDivisor({ weeklyHours: 40, weeklyMinutes: 50 })).toBeCloseTo(204.1666666667);
    expect(service.calculateNightMinutes('21:59', '22:01')).toBe(1);
    expect(service.calculateNightMinutes('22:00', '06:00', { extendAfterFive: true })).toBe(480);
    // 52m30s of clock time equals one paid night hour before the percentage.
    expect(service.calculateOvertimePay(52.5, '2026-07-27', { salary: 2000, weeklyHours: 40, nightAdditionalPercent: 20 }, 52.5)).toBeCloseTo(19.8);
    expect(service.calculateNightMinutes('00:30', '03:30')).toBe(180);
    expect(service.calculateNightMinutes('21:30', '22:30')).toBe(30);
    expect(service.calculateNightMinutes('22:30', '06:00', { extendAfterFive: true })).toBe(390);
    expect(service.calculateNightMinutes('21:00', '06:00', { extendAfterFive: true })).toBe(480);
  });
  it('desconta intervalo noturno e valida intervalo que atravessa meia-noite', () => {
    const entry = { startTime: '21:00', endTime: '02:00', breakStart: '23:30', breakEnd: '00:30' };
    expect(service.calculateWorkedMinutes(entry.startTime, entry.endTime, entry.breakStart, entry.breakEnd)).toBe(240);
    expect(service.calculateEntryNightMinutes(entry)).toBe(180);
    expect(() => service.calculateWorkedMinutes('21:00', '02:00', '03:00', '04:00')).toThrow('intervalo');
  });
  it('considera prorrogação contínua após jornada contratual integralmente noturna', () => {
    const schedule = { startTime: '23:00', endTime: '05:00', workDays: ['monday'] };
    const entry = { date: '2026-07-28', startTime: '05:00', endTime: '07:00' };
    expect(service.calculateEntryNightMinutes(entry, schedule)).toBe(120);
    expect(service.calculateEntryNightMinutes(entry, { ...schedule, startTime: '20:00' })).toBe(0);
  });
  it('aplica adicionais configurados à hora noturna reduzida sem arredondamento intermediário', () => {
    const payroll = { salary: 4050, weeklyHours: 40, weeklyMinutes: 30, overtimePercent: 65, holidayOvertimePercent: 100, nightAdditionalPercent: 35 };
    expect(service.calculateOvertimePay(52.5, '2026-07-27', payroll, 52.5)).toBeCloseTo(20 * 1.65 * 1.35, 10);
    expect(service.calculateOvertimePay(52.5, '2026-07-26', payroll, 52.5)).toBeCloseTo(20 * 2 * 1.35, 10);
  });
  it('usa 100% no único dia livre de uma escala de seis dias e mantém domingo trabalhado em 65%', () => {
    const segundaASexta = { workDays: ['monday', 'tuesday', 'wednesday', 'thursday', 'friday'] };
    const domingoASexta = { workDays: ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday'] };
    const payroll = { salary: 2200, monthlyWorkload: 220 };
    expect(service.getOvertimeMultiplier('2026-07-25', segundaASexta)).toBe(1.65);
    expect(service.getOvertimeMultiplier('2026-07-25', domingoASexta)).toBe(2);
    expect(service.getOvertimeMultiplier('2026-07-26', segundaASexta)).toBe(2);
    expect(service.getOvertimeMultiplier('2026-07-26', domingoASexta)).toBe(1.65);
    expect(service.getOvertimeMultiplier('2026-12-25', segundaASexta)).toBe(2);
    expect(service.calculateOvertimePay(60, '2026-07-25', payroll, 0, segundaASexta)).toBe(16.5);
    expect(service.calculateOvertimePay(60, '2026-07-25', payroll, 0, domingoASexta)).toBe(20);
  });
});
