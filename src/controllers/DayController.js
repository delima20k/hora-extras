import { OvertimeEntry } from '../models/OvertimeEntry.js';
import { TimeCalculationService } from '../services/TimeCalculationService.js';
import { assertDateKey } from '../utils/validators.js';

const currency = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });

export class DayController {
  constructor({ state, dateService, entryRepository, closureRepository, payrollPeriodService, payrollClosureService, timeCalculationService = new TimeCalculationService(), onEntriesChanged = () => {} }) {
    this.state = state; this.dateService = dateService; this.entryRepository = entryRepository; this.closureRepository = closureRepository; this.payrollPeriodService = payrollPeriodService; this.payrollClosureService = payrollClosureService; this.timeCalculationService = timeCalculationService; this.onEntriesChanged = onEntriesChanged;
    this.view = null; this.entries = []; this.monthEntries = []; this.cycleEntries = []; this.markedDates = new Set(); this.formOpen = false; this.editingEntry = null; this.formDraft = null; this.message = ''; this.requestId = 0; this.valuesVisible = false; this.isClosed = false; this.closedPeriod = null;
  }
  get date() { return assertDateKey(this.state.selectedDate); }
  get now() { return this.dateService.now?.() || new Date(); }
  get employeeId() { if (!this.state.employee?.id) throw new Error('Cadastre o perfil antes de registrar horas extras.'); return this.state.employee.id; }
  async open(view, onBack, { alwaysShowForm = false } = {}) { const requestId = ++this.requestId; this.view = view; this.onBack = onBack; this.alwaysShowForm = alwaysShowForm; this.formOpen = this.formOpen || alwaysShowForm; this.view.renderLoading(); await this.refresh(requestId); }
  close() { this.requestId += 1; this.view = null; this.formOpen = false; this.editingEntry = null; this.formDraft = null; this.alwaysShowForm = false; }
  async refresh(requestId = this.requestId, successMessage = '') {
    try {
      const [year, month] = this.date.split('-').map(Number);
      const [entries, monthEntries, allEntries] = await Promise.all([this.entryRepository.findByDate(this.employeeId, this.date), this.entryRepository.findByMonth(this.employeeId, month, year), this.entryRepository.findAll(this.employeeId)]);
      const currentPeriod = this.payrollPeriodService?.getCurrentPeriod(this.state.payrollSettings, this.now);
      const closures = this.closureRepository && this.payrollClosureService ? await this.payrollClosureService.sync({ employeeId: this.employeeId, entries: allEntries, payrollSettings: this.state.payrollSettings, workSchedule: this.state.workSchedule, closureRepository: this.closureRepository, now: this.now }) : [];
      if (requestId !== this.requestId) return;
      this.entries = entries; this.monthEntries = monthEntries; this.markedDates = new Set(allEntries.map((entry) => entry.date)); this.cycleEntries = currentPeriod ? allEntries.flatMap((entry) => this.timeCalculationService.calculateEntrySegments(entry, this.state.payrollSettings, this.state.workSchedule)).filter((entry) => this.payrollPeriodService.getPeriodForDate(entry.date, this.state.payrollSettings)?.endDate === currentPeriod.endDate) : monthEntries;
      const period = this.payrollPeriodService?.getPeriodForDate(this.date, this.state.payrollSettings);
      const reopened = period && closures.some((closure) => closure.endDate === period.endDate && closure.status === 'reopened');
      this.isClosed = !reopened && (this.payrollPeriodService?.isClosed(this.date, this.state.payrollSettings, this.now) || false); this.closedPeriod = this.isClosed ? period : null; this.message = successMessage;
    } catch (error) { if (requestId !== this.requestId) return; this.message = successMessage ? `${successMessage} Não foi possível atualizar os totais: ${error.message}` : error.message; }
    if (requestId === this.requestId) this.render();
  }
  render() {
    if (!this.view) return;
    const entries = this.entries.map((entry) => {
      const settings = this.timeCalculationService.getSettingsForDate(this.state.payrollSettings, entry.date);
      const multiplier = this.timeCalculationService.getOvertimeMultiplier(entry.date, this.state.workSchedule, settings);
      const segments = this.timeCalculationService.calculateEntrySegments(entry, this.state.payrollSettings, this.state.workSchedule);
      return { ...entry, segments, displayDuration: this.timeCalculationService.formatDuration(entry.durationMinutes), endsNextDay: this.timeCalculationService.isNextDay(entry.startTime, entry.endTime), multiplier, nightMinutes: segments.reduce((n, s) => n + s.nightMinutes, 0), nightPay: segments.reduce((n, s) => n + s.nightPay, 0), pay: segments.reduce((n, s) => n + s.pay, 0) };
    });
    const totals = this.calculateTotals(entries);
    const monthlyEntries = this.cycleEntries.map((entry) => entry._segment ? entry : ({ ...entry, segments: this.timeCalculationService.calculateEntrySegments(entry, this.state.payrollSettings, this.state.workSchedule) }));
    const monthlyTotals = this.calculateTotals(monthlyEntries);
    const salary = Number(this.state.payrollSettings?.salary) || 0;
    const normalRate = this.timeCalculationService.getHourlyRate(this.state.payrollSettings);
    this.view.render({ date: this.date, workSchedule: this.state.workSchedule, entries, markedDates: this.markedDates, totalDuration: this.timeCalculationService.formatDuration(totals.totalMinutes), formOpen: this.formOpen && !this.isClosed, editingEntry: this.editingEntry, formDraft: this.formDraft, message: this.message, showMonthSummary: this.alwaysShowForm, monthlyTotals, hourlyRates: { normal: normalRate, extra65: normalRate * (1 + (this.state.payrollSettings?.overtimePercent ?? 65) / 100), extra100: normalRate * (1 + (this.state.payrollSettings?.holidayOvertimePercent ?? 100) / 100) }, regularPercent: this.state.payrollSettings?.overtimePercent ?? 65, restPercent: this.state.payrollSettings?.holidayOvertimePercent ?? 100, valuesVisible: this.valuesVisible, employee: this.state.employee, salary, isClosed: this.isClosed, closedMessage: this.closedPeriod ? `Esta folha foi fechada em ${this.payrollPeriodService.formatDate(this.closedPeriod.endDate)}. Este dia não aceita novos lançamentos.` : '', ...totals }, {
      onBack: this.onBack, onAdd: () => this.openCreateForm(), onEdit: (entry) => this.openEditForm(entry), onCancel: () => this.closeForm(), onSave: (data) => this.save(data), onDelete: (entry) => this.delete(entry), onTimeChange: (...args) => this.updateDurationPreview(...args), onSelectDate: (date) => this.selectDate(date), onToggleValues: () => this.toggleValues(), onReopen: () => this.reopenPeriod()
    });
  }
  calculateTotals(entries) {
    const totalDurationMinutes = this.timeCalculationService.sumDurations(entries);
    return entries.flatMap((entry) => entry.segments || [entry]).reduce((result, entry) => {
      if (entry.isNormal) { result.normalMinutes += entry.durationMinutes; } else if (entry.isRestRate ?? entry.multiplier === 2) { result.minutes100 += entry.durationMinutes; result.value100 += entry.pay - (entry.nightPay || 0); } else { result.minutes65 += entry.durationMinutes; result.value65 += entry.pay - (entry.nightPay || 0); }
      result.nightMinutes += entry.nightMinutes || 0; result.nightPay += entry.nightPay || 0;
      result.pay += entry.pay; return result;
    }, { normalMinutes: 0, minutes65: 0, minutes100: 0, pay: 0, totalMinutes: totalDurationMinutes, value65: 0, value100: 0, nightMinutes: 0, nightPay: 0 });
  }
  openCreateForm() { try { this.ensureOpenPeriod(); this.employeeId; this.formOpen = true; this.editingEntry = null; this.formDraft = null; this.message = ''; } catch (error) { this.message = error.message; } this.render(); }
  openEditForm(entry) { try { this.ensureOpenPeriod(); this.formOpen = true; this.editingEntry = entry; this.formDraft = null; this.message = ''; } catch (error) { this.message = error.message; } this.render(); }
  closeForm() { this.formOpen = this.alwaysShowForm; this.editingEntry = null; this.formDraft = null; this.message = ''; this.render(); }
  selectDate(date) {
    try { this.state.selectedDate = assertDateKey(date); const [year, month] = date.split('-').map(Number); this.state.selectedYear = year; this.state.selectedMonth = month; this.formOpen = this.alwaysShowForm; this.editingEntry = null; this.formDraft = null; this.refresh(); }
    catch (error) { this.message = error.message; this.render(); }
  }
  toggleValues() { this.valuesVisible = !this.valuesVisible; this.render(); }
  ensureOpenPeriod() { if (this.isClosed) throw new Error(this.closedPeriod ? `Esta folha foi fechada em ${this.payrollPeriodService.formatDate(this.closedPeriod.endDate)}.` : 'Esta folha já foi fechada.'); }
  async ensureEntryPeriodsOpen(entry) {
    if (!this.payrollPeriodService) return;
    const closures = this.closureRepository ? await this.closureRepository.findAll(this.employeeId) : [];
    const reopened = new Set(closures.filter((item) => item.status === 'reopened').map((item) => item.endDate));
    const blocked = this.timeCalculationService.calculateEntrySegments(entry, this.state.payrollSettings, this.state.workSchedule).some((part) => this.payrollPeriodService.isClosed(part.date, this.state.payrollSettings, this.now) && !reopened.has(this.payrollPeriodService.getPeriodForDate(part.date, this.state.payrollSettings)?.endDate));
    if (blocked) throw new Error('O lançamento inclui uma folha fechada. Reabra-a antes de alterar.');
  }
  async reopenPeriod() {
    if (!this.isClosed || !this.closedPeriod || !this.closureRepository) return;
    if (!window.confirm(`Reabrir a folha encerrada em ${this.payrollPeriodService.formatDate(this.closedPeriod.endDate)}? Os valores do fechamento anterior serão preservados como histórico.`)) return;
    try {
      const period = this.closedPeriod; const closures = await this.closureRepository.findAll(this.employeeId); const existing = closures.find((item) => item.endDate === period.endDate);
      const now = new Date().toISOString();
      const record = existing ? { ...existing, status: 'reopened', reopenedAt: now } : { id: `${this.employeeId}:${period.endDate}`, employeeId: this.employeeId, ...period, status: 'reopened', reopenedAt: now, closedAt: null, totalPay: 0, totalMinutes: 0, minutes65: 0, minutes100: 0, value65: 0, value100: 0, nightMinutes: 0, nightPay: 0 };
      await this.closureRepository.save(record); await this.refresh(this.requestId, 'Folha reaberta. O fechamento anterior foi preservado.');
    } catch (error) { this.message = error.message || 'Não foi possível reabrir a folha.'; this.render(); }
  }
  updateDurationPreview(startTime, endTime, breakStart = '', breakEnd = '') {
    if (!startTime || !endTime) return this.view?.updateDurationPreview({ text: '', isError: false });
    try {
      this.ensureOpenPeriod();
      const duration = this.timeCalculationService.calculateWorkedMinutes(startTime, endTime, breakStart, breakEnd);
      const settings = this.timeCalculationService.getSettingsForDate(this.state.payrollSettings, this.date); const multiplier = this.timeCalculationService.getOvertimeMultiplier(this.date, this.state.workSchedule, settings);
      const changedTimes = this.editingEntry && Object.entries({ startTime, endTime, breakStart, breakEnd }).some(([key, value]) => (this.editingEntry[key] || '') !== (value || ''));
      const segments = this.timeCalculationService.calculateEntrySegments({ date: this.date, startTime, endTime, breakStart, breakEnd, classifyNormal: !this.editingEntry || Boolean(this.editingEntry.classifyNormal) || Boolean(changedTimes) }, this.state.payrollSettings, this.state.workSchedule); const nightMinutes = segments.reduce((n, s) => n + s.nightMinutes, 0); const pay = segments.reduce((n, s) => n + s.pay, 0);
      const nightText = nightMinutes ? ` · noturno ${settings.nightAdditionalPercent || 20}%: ${this.timeCalculationService.formatDuration(nightMinutes)}` : '';
      const rates = [...new Set(segments.map((segment) => segment.isNormal ? 'normal' : `${Math.round((segment.multiplier - 1) * 10000) / 100}%`))].join(' / ');
      this.view?.updateDurationPreview({ text: `Duração: ${this.timeCalculationService.formatDuration(duration)} · adicional de ${rates}${nightText} · ${currency.format(pay)}.`, isError: false });
    } catch (error) { this.view?.updateDurationPreview({ text: error.message, isError: true, warning: '' }); }
  }
  getAdjacentDates() {
    const [year, month, day] = this.date.split('-').map(Number);
    return [-1, 0, 1].map((offset) => { const value = new Date(year, month - 1, day + offset); return `${value.getFullYear()}-${String(value.getMonth() + 1).padStart(2, '0')}-${String(value.getDate()).padStart(2, '0')}`; });
  }
  async getEntriesForOverlap() { return (await Promise.all(this.getAdjacentDates().map((date) => this.entryRepository.findByDate(this.employeeId, date)))).flat(); }
  async save(data) {
    this.formDraft = { ...data };
    try {
      this.ensureOpenPeriod();
      this.timeCalculationService.calculateDuration(data.startTime, data.endTime);
      const changedTimes = this.editingEntry && ['startTime', 'endTime', 'breakStart', 'breakEnd'].some((key) => (this.editingEntry[key] || '') !== (data[key] || ''));
      const updated = this.editingEntry ? new OvertimeEntry(this.editingEntry, this.timeCalculationService).update(data, this.timeCalculationService) : null;
      const entry = updated ? new OvertimeEntry({ ...updated.toObject(), classifyNormal: changedTimes || updated.classifyNormal }, this.timeCalculationService) : new OvertimeEntry({ employeeId: this.employeeId, date: this.date, classifyNormal: true, ...data }, this.timeCalculationService);
      if (this.editingEntry) await this.ensureEntryPeriodsOpen(this.editingEntry);
      await this.ensureEntryPeriodsOpen(entry);
      if (this.entryRepository.saveIfNoOverlap) await this.entryRepository.saveIfNoOverlap(entry, this.getAdjacentDates(), this.editingEntry?.id || null);
      else { if (this.timeCalculationService.hasOverlap(entry, await this.getEntriesForOverlap(), this.editingEntry?.id)) throw new Error('Este horário se sobrepõe a outro lançamento do mesmo dia.'); if (this.editingEntry) await this.entryRepository.update(entry); else await this.entryRepository.create(entry); }
      const wasEditing = Boolean(this.editingEntry); this.formOpen = this.alwaysShowForm; this.editingEntry = null; this.formDraft = null;
      await this.refresh(this.requestId, wasEditing ? 'Lançamento atualizado com sucesso.' : 'Hora extra salva com sucesso no aparelho.'); this.onEntriesChanged({ date: this.date });
    } catch (error) { this.message = error.message || 'Não foi possível salvar a hora extra.'; this.render(); }
  }
  async delete(entry) {
    if (this.isClosed) { this.message = this.closedPeriod ? `Esta folha foi fechada em ${this.payrollPeriodService.formatDate(this.closedPeriod.endDate)}.` : 'Esta folha já foi fechada.'; this.render(); return; }
    if (!window.confirm('Deseja realmente excluir este lançamento?')) return;
    try { await this.ensureEntryPeriodsOpen(entry); await this.entryRepository.delete(entry); await this.refresh(this.requestId, 'Lançamento excluído.'); this.onEntriesChanged({ date: this.date }); }
    catch (error) { this.message = error.message || 'Não foi possível excluir o lançamento.'; this.render(); }
  }
}
