import { assertClosingStrategy, assertIntegerInRange, assertPositive, assertDateKey, newId } from '../utils/validators.js';

export class PayrollSettings {
  constructor({ id = newId(), employeeId, salary, payrollClosingDay, invalidClosingDayStrategy = 'last-day-of-month', monthlyWorkload, weeklyHours, weeklyMinutes = 0, workloadMode = 'manual', nightAdditionalPercent = 20, overtimePercent = 65, holidayOvertimePercent = 100, stateHolidays = [], municipalHolidays = [], effectiveFrom = null, history = [], createdAt = new Date().toISOString(), updatedAt = createdAt } = {}) {
    if (!employeeId) throw new Error('Funcionário é obrigatório.');
    const legacyWeeklyHours = monthlyWorkload === undefined ? 44 : Number(monthlyWorkload) / 5;
    this.id = String(id); this.employeeId = String(employeeId); this.salary = assertPositive(salary, 'Salário'); this.payrollClosingDay = assertIntegerInRange(payrollClosingDay, 1, 31, 'Dia de fechamento'); this.invalidClosingDayStrategy = assertClosingStrategy(invalidClosingDayStrategy);
    if (!['manual', 'automatic'].includes(workloadMode)) throw new Error('Modo de jornada inválido.'); this.workloadMode = workloadMode;
    this.weeklyHours = weeklyHours === undefined ? Math.floor(assertPositive(legacyWeeklyHours, 'Horas semanais')) : assertIntegerInRange(weeklyHours, 0, 168, 'Horas semanais'); this.weeklyMinutes = weeklyHours === undefined ? Math.round((legacyWeeklyHours - this.weeklyHours) * 60) : assertIntegerInRange(weeklyMinutes, 0, 59, 'Minutos semanais');
    if (this.weeklyHours * 60 + this.weeklyMinutes <= 0 || this.weeklyHours * 60 + this.weeklyMinutes > 168 * 60) throw new Error('Jornada semanal inválida.');
    this.monthlyWorkload = (this.weeklyHours * 60 + this.weeklyMinutes) * 5 / 60;
    this.nightAdditionalPercent = assertPositive(nightAdditionalPercent, 'Adicional noturno'); this.overtimePercent = assertPositive(overtimePercent, 'Adicional de hora extra'); this.holidayOvertimePercent = assertPositive(holidayOvertimePercent, 'Adicional de hora extra em descanso');
    const validateHolidays = (items) => { if (!Array.isArray(items)) throw new Error('Lista de feriados inválida.'); return [...new Set(items.map((item) => { if (typeof item !== 'string') throw new Error('Data de feriado inválida.'); assertDateKey(/^\d{2}-\d{2}$/.test(item) ? `2000-${item}` : item); return item; }))].sort(); };
    this.stateHolidays = validateHolidays(stateHolidays); this.municipalHolidays = validateHolidays(municipalHolidays);
    this.effectiveFrom = effectiveFrom ? assertDateKey(effectiveFrom) : '1900-01-01'; this.history = Array.isArray(history) ? history : []; this.createdAt = createdAt; this.updatedAt = updatedAt;
  }
  update(data) { return new PayrollSettings({ ...this.toObject(), ...data, id: this.id, employeeId: this.employeeId, createdAt: this.createdAt, updatedAt: new Date().toISOString() }); }
  toObject() { return { ...this }; }
}
