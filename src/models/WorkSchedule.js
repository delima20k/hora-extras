import { assertIntegerInRange, assertTime, assertWorkDays, newId } from '../utils/validators.js';
import { WORK_DAYS } from '../utils/constants.js';

export class WorkSchedule {
  constructor({ id = newId(), employeeId, workDays, restDays = [], startTime, endTime, breakDurationMinutes = 0, dailySchedules = {}, shiftType = 'mixed', effectiveFrom = '1900-01-01', history = [], createdAt = new Date().toISOString(), updatedAt = createdAt } = {}) {
    if (!employeeId) throw new Error('Funcionário é obrigatório.');
    if (!['day', 'night', 'mixed'].includes(shiftType)) throw new Error('Tipo de jornada inválido.');
    this.id = String(id); this.employeeId = String(employeeId); this.workDays = assertWorkDays(workDays); this.startTime = assertTime(startTime, 'Horário de entrada'); this.endTime = assertTime(endTime, 'Horário de saída'); this.breakDurationMinutes = assertIntegerInRange(breakDurationMinutes, 0, 1440, 'Intervalo'); this.shiftType = shiftType; this.effectiveFrom = effectiveFrom; this.history = Array.isArray(history) ? history : []; this.createdAt = createdAt; this.updatedAt = updatedAt;
    if (!Array.isArray(restDays) || restDays.some((day) => !WORK_DAYS.some(([name]) => name === day)) || restDays.some((day) => this.workDays.includes(day))) throw new Error('Selecione dias de descanso diferentes dos dias normais de trabalho.');
    this.restDays = [...new Set(restDays)];
    if (!dailySchedules || typeof dailySchedules !== 'object' || Array.isArray(dailySchedules)) throw new Error('Escala diária inválida.');
    this.dailySchedules = {};
    for (const [day, item] of Object.entries(dailySchedules)) {
      if (!WORK_DAYS.some(([name]) => name === day) || !item) throw new Error('Dia da escala inválido.');
      const start = assertTime(item.startTime, 'Entrada diária'); const end = assertTime(item.endTime, 'Saída diária');
      if (item.breakDurationMinutes === '' || item.breakDurationMinutes == null) throw new Error('Informe o intervalo diário em minutos.');
      const pause = assertIntegerInRange(item.breakDurationMinutes, 0, 1439, 'Intervalo diário');
      const minutes = (time) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3));
      const duration = (minutes(end) - minutes(start) + 1440) % 1440;
      if (!duration || pause >= duration) throw new Error('Verifique os horários e intervalo da escala diária.');
      this.dailySchedules[day] = { startTime: start, endTime: end, breakDurationMinutes: pause };
    }
  }
  update(data) { return new WorkSchedule({ ...this.toObject(), ...data, id: this.id, employeeId: this.employeeId, createdAt: this.createdAt, updatedAt: new Date().toISOString() }); }
  toObject() { return { ...this }; }
}
