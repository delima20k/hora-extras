export class CalendarController {
  constructor({ state, storage, calendarService, entryRepository = null, onDaySelected = () => {} }) {
    this.state = state; this.storage = storage; this.calendarService = calendarService; this.onDaySelected = onDaySelected; this.view = null;
    this.entryRepository = entryRepository; this.markedDates = new Set(); this.requestId = 0;
    if (!this.calendarService.isValidDateKey(this.state.selectedDate)) this.state.selectedDate = null;
  }
  attachView(view) { this.view = view; this.render(); }
  render() {
    if (!this.view) return;
    const requestId = ++this.requestId;
    this.renderCurrentMonth();
    void this.loadMarkedDates(requestId).then(() => {
      if (requestId === this.requestId && this.view) this.renderCurrentMonth();
    });
  }
  renderCurrentMonth() {
    this.view.renderMonth({ month: this.state.selectedMonth, year: this.state.selectedYear, title: this.calendarService.getMonthTitle(this.state.selectedMonth, this.state.selectedYear), weekdayLabels: this.calendarService.getWeekdayLabels(), weeks: this.calendarService.getMonthWeeks(this.state.selectedMonth, this.state.selectedYear, this.state.selectedDate), markedDates: this.markedDates }, { onPrevious: () => this.changeMonth(-1), onNext: () => this.changeMonth(1), onDaySelected: (day) => this.selectDay(day) });
  }
  async loadMarkedDates(requestId) {
    this.markedDates = new Set();
    if (!this.entryRepository || !this.state.employee?.id) return;
    try {
      const entries = await this.entryRepository.findByMonth(this.state.employee.id, this.state.selectedMonth, this.state.selectedYear);
      if (requestId === this.requestId) this.markedDates = new Set(entries.map((entry) => entry.date));
    } catch {
      if (requestId === this.requestId) this.markedDates = new Set();
    }
  }
  persist() { this.storage.set('selectedPeriod', { month: this.state.selectedMonth, year: this.state.selectedYear, selectedDate: this.state.selectedDate }); }
  changeMonth(offset) { const period = this.calendarService.getPeriodFromOffset(this.state.selectedMonth, this.state.selectedYear, offset); this.state.selectedMonth = period.month; this.state.selectedYear = period.year; this.persist(); this.render(); }
  selectDay(day) {
    const previousDate = this.state.selectedDate; const changesPeriod = !day.isCurrentMonth;
    this.state.selectedDate = day.date;
    if (changesPeriod) { this.state.selectedMonth = day.month; this.state.selectedYear = day.year; }
    this.persist();
    const selectedDay = this.calendarService.getDayByDate(day.date, this.state.selectedMonth, this.state.selectedYear, this.state.selectedDate);
    if (changesPeriod) this.render(); else this.view?.updateSelection(previousDate, selectedDay);
    this.onDaySelected(selectedDay);
  }
}
