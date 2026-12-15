import { TimeCalculationService } from '../services/TimeCalculationService.js';
import { PayrollPeriodService } from '../services/PayrollPeriodService.js';

const emptyBreakdown = () => ({ minutes65: 0, minutes100: 0, value65: 0, value100: 0, nightMinutes: 0, nightPay: 0, totalMinutes: 0, totalPay: 0 });

export class TotalController {
  constructor({ state, entryRepository, closureRepository, payrollPeriodService = new PayrollPeriodService(), payrollClosureService, dateService, timeCalculationService = new TimeCalculationService(), onAdd = () => {} }) { this.state = state; this.entryRepository = entryRepository; this.closureRepository = closureRepository; this.payrollPeriodService = payrollPeriodService; this.payrollClosureService = payrollClosureService; this.dateService = dateService; this.timeCalculationService = timeCalculationService; this.onAdd = onAdd; this.view = null; this.requestId = 0; }
  async open(view) { const requestId = ++this.requestId; this.view = view; this.view.renderLoading(this.view.container); await this.refresh(requestId); }
  close() { this.requestId += 1; this.view = null; }
  addToBreakdown(breakdown, entry) {
    const segments = entry._segment ? [entry] : this.timeCalculationService.calculateEntrySegments(entry, this.state.payrollSettings, this.state.workSchedule);
    for (const segment of segments) {
      breakdown.totalMinutes += segment.durationMinutes; breakdown.totalPay += segment.pay;
      breakdown.nightMinutes += segment.nightMinutes; breakdown.nightPay += segment.nightPay;
      if (segment.isNormal) { /* Jornada normal já remunerada pelo salário. */ } else if (segment.isRestRate) { breakdown.minutes100 += segment.durationMinutes; breakdown.value100 += segment.pay - segment.nightPay; } else { breakdown.minutes65 += segment.durationMinutes; breakdown.value65 += segment.pay - segment.nightPay; }
    }
  }
  summarize(entries) { return entries.reduce((summary, entry) => { this.addToBreakdown(summary, entry); return summary; }, emptyBreakdown()); }
  createPeriodRows(period, entries) {
    return entries.map((entry) => ({ date: entry.date, entries: [entry], startTime: entry.startTime, endTime: entry.endTime, totalMinutes: entry.durationMinutes, rateLabel: entry.isNormal ? 'Normal' : `${Math.round((entry.multiplier - 1) * 10000) / 100}%`, pay: entry.pay }));
  }
  async refresh(requestId = this.requestId) {
    if (!this.view) return;
    try {
      const employeeId = this.state.employee?.id;
      const entries = employeeId ? await this.entryRepository.findAll(employeeId) : [];
      const now = this.dateService?.now?.() || new Date();
      const closures = employeeId && this.closureRepository ? await (this.payrollClosureService ? this.payrollClosureService.sync({ employeeId, entries, payrollSettings: this.state.payrollSettings, workSchedule: this.state.workSchedule, closureRepository: this.closureRepository, now }) : this.closureRepository.findAll(employeeId)) : [];
      const reopened = new Set(closures.filter((closure) => closure.status === 'reopened').map((closure) => closure.endDate));
      const currentPeriod = this.payrollPeriodService.getCurrentPeriod(this.state.payrollSettings, now);
      const reports = new Map();
      for (const source of entries) {
        const segments = this.timeCalculationService.calculateEntrySegments(source, this.state.payrollSettings, this.state.workSchedule);
        const isClosed = segments.some((part) => this.payrollPeriodService.isClosed(part.date, this.state.payrollSettings, now) && !reopened.has(this.payrollPeriodService.getPeriodForDate(part.date, this.state.payrollSettings)?.endDate));
        for (const segment of segments) {
        const entry = { ...segment, isClosed };
        const period = this.payrollPeriodService.getPeriodForDate(entry.date, this.state.payrollSettings);
        const monthKey = period?.endDate.slice(0, 7) || entry.date.slice(0, 7);
        if (!reports.has(monthKey)) reports.set(monthKey, { key: monthKey, period, entries: [], pending: emptyBreakdown(), received: emptyBreakdown(), total: emptyBreakdown() });
        const report = reports.get(monthKey); report.entries.push(entry); this.addToBreakdown(report.total, entry); this.addToBreakdown(entry.paymentStatus === 'received' ? report.received : report.pending, entry);
        }
      }
      for (const report of reports.values()) {
        report.rows = this.createPeriodRows(report.period, report.entries);
        report.isCurrent = currentPeriod?.endDate === report.period?.endDate;
      }
      const months = [...reports.values()].sort((left, right) => left.key.localeCompare(right.key));
      const total = this.summarize(entries);
      const received = this.summarize(entries.filter((entry) => entry.paymentStatus === 'received'));
      const pending = this.summarize(entries.filter((entry) => entry.paymentStatus !== 'received'));
      if (requestId !== this.requestId || !this.view) return;
      this.view.render(this.view.container, this.state, { months, total, received, pending, closures, currentPeriod, message: employeeId ? '' : 'Cadastre seu perfil para gerar o relatório.' }, { onAdd: this.onAdd, onDelete: (entry) => this.deleteEntry(entry), onPaymentChange: (entry, paymentStatus) => this.setPaymentStatus(entry, paymentStatus) });
    } catch (error) {
      if (requestId !== this.requestId || !this.view) return;
      this.view.render(this.view.container, this.state, { months: [], closures: [], total: emptyBreakdown(), received: emptyBreakdown(), pending: emptyBreakdown(), message: error.message || 'Não foi possível carregar o relatório.' });
    }
  }
  async setPaymentStatus(entry, paymentStatus) {
    try { await this.entryRepository.setPaymentStatus(entry, paymentStatus); await this.refresh(); }
    catch (error) { if (this.view) this.view.renderMessage(error.message || 'Não foi possível atualizar o pagamento.'); }
  }
  async deleteEntry(entry) {
    if (!window.confirm('Deseja realmente excluir este lançamento? Se atravessar a meia-noite, todas as suas partes serão excluídas.')) return;
    try {
      const source = await this.entryRepository.findById(entry.id);
      if (!source || source.employeeId !== this.state.employee?.id || source.status !== 'active') throw new Error('Lançamento não encontrado.');
      const now = this.dateService?.now?.() || new Date();
      const closures = this.closureRepository ? await this.closureRepository.findAll(this.state.employee.id) : [];
      const reopened = new Set(closures.filter((closure) => closure.status === 'reopened').map((closure) => closure.endDate));
      if (this.timeCalculationService.calculateEntrySegments(source, this.state.payrollSettings, this.state.workSchedule).some((part) => this.payrollPeriodService.isClosed(part.date, this.state.payrollSettings, now) && !reopened.has(this.payrollPeriodService.getPeriodForDate(part.date, this.state.payrollSettings)?.endDate))) throw new Error('Este lançamento pertence a uma folha fechada e não pode ser excluído.');
      await this.entryRepository.delete(source); await this.refresh();
    } catch (error) { this.view?.renderMessage(error.message || 'Não foi possível excluir o lançamento.'); }
  }
}
