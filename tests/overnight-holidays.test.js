import { describe, expect, it } from 'vitest';
import { TimeCalculationService } from '../src/services/TimeCalculationService.js';
import { PayrollClosureService } from '../src/services/PayrollClosureService.js';
import { TotalController } from '../src/controllers/TotalController.js';

const time = new TimeCalculationService();
const settings = { salary: 2000, weeklyHours: 40, weeklyMinutes: 0, overtimePercent: 65, holidayOvertimePercent: 100, nightAdditionalPercent: 20 };
const entry = { id: 'fake', status: 'active', date: '2026-07-25', startTime: '23:00', endTime: '01:00', durationMinutes: 120 };

describe('classificação por data e feriados locais', () => {
  it('divide sábado e domingo, aplicando a cada trecho seu adicional', () => {
    const segments = time.calculateEntrySegments(entry, settings);
    expect(segments.map((s) => [s.date, s.durationMinutes, s.nightMinutes, s.multiplier])).toEqual([['2026-07-25', 60, 60, 1.65], ['2026-07-26', 60, 60, 2]]);
    expect(segments.reduce((sum, s) => sum + s.pay, 0)).toBeCloseTo((60 / 52.5) * 10 * 1.2 * (1.65 + 2));
    const total = new PayrollClosureService().summarize([entry], settings);
    expect(total.minutes65).toBe(60); expect(total.minutes100).toBe(60);
  });
  it('desconta intervalo atravessando meia-noite em cada data', () => {
    const segments = time.calculateEntrySegments({ ...entry, breakStart: '23:30', breakEnd: '00:30', durationMinutes: 60 }, settings);
    expect(segments.map((s) => [s.durationMinutes, s.nightMinutes])).toEqual([[30, 30], [30, 30]]);
  });
  it('divide também a entrada em feriado nacional', () => {
    const segments = time.calculateEntrySegments({ ...entry, date: '2026-12-24' }, settings);
    expect(segments.map((s) => [s.date, s.multiplier])).toEqual([['2026-12-24', 1.65], ['2026-12-25', 2]]);
  });
  it('mantém a prorrogação noturna após a divisão sem incluir a hora diurna anterior', () => {
    const segments = time.calculateEntrySegments({ ...entry, date: '2026-07-24', startTime: '21:00', endTime: '06:00', durationMinutes: 540 }, settings);
    expect(segments.map((s) => [s.durationMinutes, s.nightMinutes])).toEqual([[180, 120], [360, 360]]);
  });
  it('aplica feriados estaduais e municipais somente quando informados', () => {
    expect(time.isHoliday('2026-07-09')).toBe(false);
    expect(time.isHoliday('2026-06-13')).toBe(false);
    expect(time.isHoliday('2026-06-04')).toBe(false); // Corpus Christi é ponto facultativo federal.
    expect(time.isHoliday('2026-07-09', { stateHolidays: ['07-09'] })).toBe(true);
    expect(time.isHoliday('2026-06-13', { municipalHolidays: ['2026-06-13'] })).toBe(true);
    expect(time.isHoliday('2027-06-13', { municipalHolidays: ['2026-06-13'] })).toBe(false);
    expect(time.isHoliday('2026-12-25')).toBe(true);
  });
  it('usa salário e percentuais vigentes em cada lado da meia-noite', () => {
    const history = { ...settings, salary: 4000, overtimePercent: 70, effectiveFrom: '2026-07-26', history: [{ ...settings, effectiveFrom: '2026-01-01', effectiveTo: '2026-07-26' }] };
    const segments = time.calculateEntrySegments(entry, history);
    expect(segments[0].pay).toBeCloseTo((60 / 52.5) * 10 * 1.2 * 1.65);
    expect(segments[1].pay).toBeCloseTo((60 / 52.5) * 20 * 1.2 * 2);
  });
  it('usa os mesmos segmentos no relatório e no fechamento', () => {
    const report = new TotalController({ state: { payrollSettings: settings }, entryRepository: {} });
    const total = report.summarize([entry]);
    const closure = new PayrollClosureService().summarize([entry], settings);
    expect(total.totalPay).toBeCloseTo(closure.totalPay);
    expect([total.minutes65, total.minutes100]).toEqual([60, 60]);
  });
});
