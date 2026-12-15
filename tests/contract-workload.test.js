import { describe, expect, it } from 'vitest';
import { calculateContractWorkload } from '../src/services/ContractWorkload.js';
import { TimeCalculationService } from '../src/services/TimeCalculationService.js';

describe('jornada contratual automática', () => {
  const schedule = { startTime: '08:10', endTime: '17:15', breakDurationMinutes: 60, workDays: ['monday', 'tuesday', 'wednesday', 'thursday', 'friday'] };
  it('usa minutos exatos e multiplica por cinco sem arredondar', () => {
    const result = calculateContractWorkload(schedule);
    expect(result).toEqual({ weeklyHours: 40, weeklyMinutes: 25, monthlyWorkload: 2425 * 5 / 60 });
    expect(new TimeCalculationService().getMonthlyDivisor(result)).toBe(result.monthlyWorkload);
  });
  it('considera a virada da meia-noite e deduz o intervalo', () => {
    expect(calculateContractWorkload({ ...schedule, startTime: '22:00', endTime: '06:00', breakDurationMinutes: 45 }).weeklyMinutes).toBe(15);
  });
  it('soma horários e intervalos específicos por dia', () => {
    const result = calculateContractWorkload({ ...schedule, dailySchedules: { monday: { startTime: '10:00', endTime: '14:30', breakDurationMinutes: 30 } } });
    expect(result.weeklyHours).toBe(36); expect(result.weeklyMinutes).toBe(20); expect(result.monthlyWorkload).toBe(2180 * 5 / 60);
  });
  it('exige dados necessários e rejeita intervalo incompatível', () => {
    expect(() => calculateContractWorkload({ ...schedule, breakDurationMinutes: '' })).toThrow('intervalo');
    expect(() => calculateContractWorkload({ ...schedule, workDays: [] })).toThrow();
    expect(() => calculateContractWorkload({ ...schedule, endTime: schedule.startTime })).toThrow();
    expect(() => calculateContractWorkload({ ...schedule, breakDurationMinutes: 600 })).toThrow();
  });
});
