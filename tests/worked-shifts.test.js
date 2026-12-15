import { describe, expect, it } from 'vitest';
import { TimeCalculationService } from '../src/services/TimeCalculationService.js';

describe('classificação de jornada trabalhada', () => {
  const service = new TimeCalculationService();
  const schedule = { workDays: ['monday', 'tuesday', 'wednesday', 'thursday', 'friday'], startTime: '14:00', endTime: '22:40', breakDurationMinutes: 60, dailySchedules: { tuesday: { startTime: '08:00', endTime: '16:00', breakDurationMinutes: 60 } } };
  const payroll = { salary: 2200, monthlyWorkload: 220, overtimePercent: 65, holidayOvertimePercent: 100, nightAdditionalPercent: 20 };
  const calculate = (entry) => service.calculateEntrySegments({ employeeId: '1', status: 'active', classifyNormal: true, ...entry }, payroll, schedule);
  it('separa antecipação, horas normais e noturnas sem repetir o salário', () => {
    const segments = calculate({ date: '2026-07-20', startTime: '10:00', endTime: '23:40', breakStart: '18:00', breakEnd: '19:00' });
    expect(segments.map((part) => [part.isNormal, part.durationMinutes])).toEqual([[false, 240], [true, 460], [false, 60]]);
    expect(segments[0].pay).toBeCloseTo(66); expect(segments[1].pay).toBeCloseTo((40 * 60 / 52.5 * 1.2 - 40) / 60 * 10);
    expect(segments[2].nightMinutes).toBe(60); expect(segments[2].multiplier).toBe(1.65);
  });
  it('usa a escala individual e distingue sábado de domingo', () => {
    expect(calculate({ date: '2026-07-21', startTime: '08:00', endTime: '16:00' })[0].isNormal).toBe(true);
    expect(calculate({ date: '2026-07-25', startTime: '06:00', endTime: '18:00' })[0].multiplier).toBe(1.65);
    const sunday = calculate({ date: '2026-07-26', startTime: '06:00', endTime: '18:00', breakStart: '12:00', breakEnd: '13:00' });
    expect(sunday[0].multiplier).toBe(2); expect(sunday[0].durationMinutes).toBe(660); expect(sunday[0].pay).toBeCloseTo(220);
  });
  it('mantém a semântica dos lançamentos antigos sem a nova marcação', () => {
    const old = service.calculateEntrySegments({ date: '2026-07-20', startTime: '14:00', endTime: '15:00' }, payroll, schedule);
    expect(old[0].isNormal).toBe(false); expect(old[0].pay).toBeCloseTo(16.5);
  });
  it('reconhece jornada contratual noturna atravessando a meia-noite', () => {
    const nightSchedule = { workDays: ['monday'], startTime: '22:00', endTime: '06:00', breakDurationMinutes: 60 };
    const parts = service.calculateEntrySegments({ date: '2026-07-20', startTime: '22:00', endTime: '06:00', breakStart: '01:00', breakEnd: '02:00', classifyNormal: true }, payroll, nightSchedule);
    expect(parts.map((part) => [part.date, part.isNormal, part.durationMinutes])).toEqual([['2026-07-20', true, 120], ['2026-07-21', true, 300]]);
    expect(parts.reduce((sum, part) => sum + part.nightMinutes, 0)).toBe(420);
  });
  it('classifica o trecho de domingo de descanso pela data efetiva', () => {
    const saturday = { workDays: ['saturday'], startTime: '22:00', endTime: '02:00' };
    const parts = service.calculateEntrySegments({ date: '2026-07-25', startTime: '22:00', endTime: '02:00', classifyNormal: true }, payroll, saturday);
    expect(parts.map((part) => [part.date, part.isNormal, part.multiplier])).toEqual([['2026-07-25', true, 1], ['2026-07-26', false, 2]]);
  });
  it('respeita descanso semanal configurado fora do domingo', () => {
    const alternate = { ...schedule, workDays: ['wednesday', 'thursday', 'friday', 'saturday', 'sunday'], restDays: ['tuesday'] };
    const tuesday = service.calculateEntrySegments({ date: '2026-07-21', startTime: '10:00', endTime: '12:00', classifyNormal: true }, payroll, alternate);
    expect(tuesday[0].isNormal).toBe(false); expect(tuesday[0].multiplier).toBe(2);
    const sunday = service.calculateEntrySegments({ date: '2026-07-26', startTime: '10:00', endTime: '12:00', classifyNormal: true }, payroll, alternate);
    expect(sunday[0].multiplier).toBe(1.65);
  });
});
