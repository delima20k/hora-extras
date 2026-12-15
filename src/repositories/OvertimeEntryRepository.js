import { OvertimeEntry } from '../models/OvertimeEntry.js';
import { TimeCalculationService } from '../services/TimeCalculationService.js';

export class OvertimeEntryRepository {
  constructor(database) { this.database = database; }
  create(entry) { return this.database.add('overtimeEntries', entry.toObject?.() || entry); }
  update(entry) { return this.database.update('overtimeEntries', entry.toObject?.() || entry); }
  saveIfNoOverlap(entry, dates, editingId = null) {
    const calculation = new TimeCalculationService(); const value = entry.toObject?.() || entry;
    return this.database.runTransaction(['overtimeEntries'], 'readwrite', async (tx) => {
      const entries = (await Promise.all(dates.map((date) => tx.getByIndex('overtimeEntries', 'employeeId_date', [value.employeeId, date])))).flat();
      if (calculation.hasOverlap(value, entries, editingId)) throw new Error('Este horário se sobrepõe a outro lançamento do mesmo dia.');
      if (editingId) { const existing = await tx.get('overtimeEntries', editingId); if (!existing || existing.status !== 'active') throw new Error('Lançamento não encontrado ou já excluído.'); return tx.put('overtimeEntries', value); }
      return tx.add('overtimeEntries', value);
    });
  }
  async setPaymentStatus(entryOrId, paymentStatus) {
    const source = typeof entryOrId === 'string' ? await this.findById(entryOrId) : entryOrId;
    if (!source) throw new Error('Lançamento não encontrado.');
    const entry = new OvertimeEntry(source).update({ paymentStatus, receivedAt: paymentStatus === 'received' ? new Date().toISOString() : null });
    return this.update(entry);
  }
  async delete(entryOrId) {
    const source = typeof entryOrId === 'string' ? await this.findById(entryOrId) : entryOrId;
    if (!source) throw new Error('Lançamento não encontrado.');
    const deleted = new OvertimeEntry(source).softDelete(); return this.update(deleted);
  }
  findById(id) { return this.database.getById('overtimeEntries', id); }
  async findAll(employeeId, includeDeleted = false) { const entries = await this.database.getByIndex('overtimeEntries', 'employeeId', employeeId); return entries.filter((entry) => includeDeleted || entry.status === 'active').sort((left, right) => left.date.localeCompare(right.date) || left.startTime.localeCompare(right.startTime)); }
  async findByDate(employeeId, date, includeDeleted = false) {
    const entries = await this.database.getByIndex('overtimeEntries', 'employeeId_date', [employeeId, date]);
    return this.filterAndSort(entries, includeDeleted);
  }
  async findByMonth(employeeId, month, year, includeDeleted = false) {
    const prefix = `${year}-${String(month).padStart(2, '0')}-`;
    const range = IDBKeyRange.bound([employeeId, prefix], [employeeId, `${prefix}\uffff`]);
    const entries = await this.database.getByIndexRange('overtimeEntries', 'employeeId_date', range);
    return this.filterAndSort(entries, includeDeleted);
  }
  filterAndSort(entries, includeDeleted) { return entries.filter((entry) => includeDeleted || entry.status === 'active').sort((left, right) => left.date.localeCompare(right.date) || left.startTime.localeCompare(right.startTime)); }
}
