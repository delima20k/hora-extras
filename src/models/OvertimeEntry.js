import { TimeCalculationService } from '../services/TimeCalculationService.js';
import { assertDateKey, newId, optionalText } from '../utils/validators.js';

const defaultTimeCalculationService = new TimeCalculationService();
export const calculateDurationMinutes = (startTime, endTime) => defaultTimeCalculationService.calculateDuration(startTime, endTime);

export class OvertimeEntry {
  constructor({ id = newId(), employeeId, date, startTime, endTime, breakStart = '', breakEnd = '', durationMinutes, classifyNormal = false, notes = '', status = 'active', paymentStatus = 'pending', receivedAt = null, createdAt = new Date().toISOString(), updatedAt = createdAt } = {}, timeCalculationService = defaultTimeCalculationService) {
    if (!employeeId || !date) throw new Error('Funcionário e data são obrigatórios.');
    this.id = String(id); this.employeeId = String(employeeId); this.date = assertDateKey(date); this.startTime = startTime; this.endTime = endTime; this.breakStart = breakStart; this.breakEnd = breakEnd; this.durationMinutes = timeCalculationService.calculateWorkedMinutes(this.startTime, this.endTime, breakStart, breakEnd); this.notes = optionalText(notes, 300);
    this.classifyNormal = Boolean(classifyNormal);
    if (/<\/?[a-z][^>]*>/i.test(this.notes)) throw new Error('A observação não aceita HTML.');
    if (!Number.isInteger(this.durationMinutes) || this.durationMinutes <= 0) throw new Error('Duração inválida.');
    if (!['active', 'deleted'].includes(status)) throw new Error('Status inválido.');
    if (!['pending', 'received'].includes(paymentStatus)) throw new Error('Situação de pagamento inválida.');
    this.status = status; this.paymentStatus = paymentStatus; this.receivedAt = paymentStatus === 'received' ? (receivedAt || new Date().toISOString()) : null; this.createdAt = createdAt; this.updatedAt = updatedAt;
  }
  update({ startTime = this.startTime, endTime = this.endTime, breakStart = this.breakStart, breakEnd = this.breakEnd, notes = this.notes, paymentStatus = this.paymentStatus, receivedAt = this.receivedAt } = {}, timeCalculationService = defaultTimeCalculationService) { return new OvertimeEntry({ ...this.toObject(), startTime, endTime, breakStart, breakEnd, notes, paymentStatus, receivedAt, status: this.status, createdAt: this.createdAt, updatedAt: new Date().toISOString() }, timeCalculationService); }
  softDelete(timeCalculationService = defaultTimeCalculationService) { return new OvertimeEntry({ ...this.toObject(), status: 'deleted', updatedAt: new Date().toISOString() }, timeCalculationService); }
  toObject() { return { ...this }; }
}
