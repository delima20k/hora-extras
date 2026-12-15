const MINUTES_PER_DAY = 24 * 60;

const dateToMinuteOffset = (date) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date || '')) throw new Error('Data inválida para comparação de horário.');
  const [year, month, day] = date.split('-').map(Number); const value = new Date(year, month - 1, day);
  if (value.getFullYear() !== year || value.getMonth() + 1 !== month || value.getDate() !== day) throw new Error('Data inválida para comparação de horário.');
  return Math.floor(value.getTime() / 60000);
};

export class TimeCalculationService {
  isValidTime(time) { return typeof time === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(time); }
  parseTimeToMinutes(time) {
    if (!this.isValidTime(time)) throw new Error('Horário inválido. Utilize o formato HH:mm.');
    const [hours, minutes] = time.split(':').map(Number); return hours * 60 + minutes;
  }
  calculateDuration(startTime, endTime) {
    const startMinutes = this.parseTimeToMinutes(startTime); const endMinutes = this.parseTimeToMinutes(endTime);
    if (startMinutes === endMinutes) throw new Error('O horário final deve ser diferente do horário inicial.');
    const duration = endMinutes > startMinutes ? endMinutes - startMinutes : MINUTES_PER_DAY - startMinutes + endMinutes;
    if (!Number.isInteger(duration) || duration <= 0 || duration >= MINUTES_PER_DAY) throw new Error('Não foi possível calcular a duração.');
    return duration;
  }
  isNextDay(startTime, endTime) { return this.parseTimeToMinutes(endTime) < this.parseTimeToMinutes(startTime); }
  calculateWorkedMinutes(start, end, breakStart = '', breakEnd = '') {
    const duration = this.calculateDuration(start, end);
    if (!breakStart && !breakEnd) return duration;
    if (!breakStart || !breakEnd) throw new Error('Informe início e fim do intervalo.');
    const offset = (this.parseTimeToMinutes(breakStart) - this.parseTimeToMinutes(start) + MINUTES_PER_DAY) % MINUTES_PER_DAY;
    const pause = this.calculateDuration(breakStart, breakEnd);
    if (offset + pause > duration || pause >= duration) throw new Error('O intervalo deve estar dentro do lançamento.');
    return duration - pause;
  }
  calculateEntryNightMinutes(entry, workSchedule = null, payrollSettings = null) {
    const { startTime, endTime, breakStart, breakEnd } = entry;
    if (!this.isValidTime(startTime) || !this.isValidTime(endTime)) return 0;
    this.calculateWorkedMinutes(startTime, endTime, breakStart, breakEnd);
    let total = this.calculateNightMinutes(startTime, endTime, { extendAfterFive: true });
    let extendsShift = false;
    if (entry.date && startTime === '05:00') {
      const { value } = this.getDateParts(entry.date); value.setDate(value.getDate() - 1);
      const previousDate = `${value.getFullYear()}-${String(value.getMonth() + 1).padStart(2, '0')}-${String(value.getDate()).padStart(2, '0')}`;
      const schedule = this.getSettingsForDate(workSchedule, previousDate);
      const day = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'][value.getDay()]; const daily = schedule?.dailySchedules?.[day] || schedule;
      extendsShift = Boolean(daily?.startTime && this.parseTimeToMinutes(daily.startTime) >= 22 * 60 && daily.endTime === '05:00' && this.isNormalWorkday(previousDate, schedule, payrollSettings));
      if (extendsShift) total = this.calculateDuration(startTime, endTime);
    }
    if (!breakStart) return total;
    if (extendsShift) return total - this.calculateDuration(breakStart, breakEnd);
    let reducedBreak = this.calculateNightMinutes(breakStart, breakEnd);
    if (this.parseTimeToMinutes(startTime) <= 22 * 60 && total > this.calculateNightMinutes(startTime, endTime)) {
      const start = this.parseTimeToMinutes(startTime);
      const breakOffset = (this.parseTimeToMinutes(breakStart) - start + MINUTES_PER_DAY) % MINUTES_PER_DAY;
      const pauseStart = start + breakOffset; const pauseEnd = pauseStart + this.calculateDuration(breakStart, breakEnd);
      reducedBreak += Math.max(0, pauseEnd - Math.max(pauseStart, MINUTES_PER_DAY + 5 * 60));
    }
    return Math.max(0, total - reducedBreak);
  }
  getDateParts(date) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date || '')) throw new Error('Data inválida.');
    const [year, month, day] = date.split('-').map(Number);
    const value = new Date(year, month - 1, day);
    if (value.getFullYear() !== year || value.getMonth() + 1 !== month || value.getDate() !== day) throw new Error('Data inválida.');
    return { year, month, day, value };
  }
  getEasterDate(year) {
    const a = year % 19; const b = Math.floor(year / 100); const c = year % 100; const d = Math.floor(b / 4); const e = b % 4; const f = Math.floor((b + 8) / 25); const g = Math.floor((b - f + 1) / 3); const h = (19 * a + b - d - g + 15) % 30; const i = Math.floor(c / 4); const k = c % 4; const l = (32 + 2 * e + 2 * i - h - k) % 7; const m = Math.floor((a + 11 * h + 22 * l) / 451); const month = Math.floor((h + l - 7 * m + 114) / 31); const day = (h + l - 7 * m + 114) % 31 + 1;
    return new Date(year, month - 1, day);
  }
  isHoliday(date, settings = null) {
    const { year, month, day, value } = this.getDateParts(date);
    const fixed = new Set([
      '1-1', '4-21', '5-1', '9-7', '10-12', '11-2', '11-15', '12-25'
    ]);
    if (fixed.has(`${month}-${day}`) || (year >= 2024 && month === 11 && day === 20)) return true;
    const monthDay = date.slice(5);
    if ([...(settings?.stateHolidays || []), ...(settings?.municipalHolidays || [])].some((item) => item === date || item === monthDay)) return true;
    const easter = this.getEasterDate(year);
    const diff = Math.round((value - easter) / 86400000);
    return diff === -2;
  }
  getOvertimeMultiplier(date, workSchedule = null, payrollSettings = null) {
    workSchedule = this.getSettingsForDate(workSchedule, date);
    const { value } = this.getDateParts(date);
    const regular = 1 + (Number(payrollSettings?.overtimePercent) || 65) / 100;
    const rest = 1 + (Number(payrollSettings?.holidayOvertimePercent) || 100) / 100;
    if (this.isHoliday(date, payrollSettings)) return rest;
    const weekdays = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
    const workDays = workSchedule?.workDays;
    if (workSchedule?.restDays?.length) return workSchedule.restDays.includes(weekdays[value.getDay()]) ? rest : regular;
    if (Array.isArray(workDays) && workDays.includes(weekdays[value.getDay()])) return regular;
    if (Array.isArray(workDays) && workDays.length === 6) return rest;
    return value.getDay() === 0 ? rest : regular;
  }
  calculateNightMinutes(startTime, endTime, { extendAfterFive = false } = {}) {
    if (!this.isValidTime(startTime) || !this.isValidTime(endTime)) return 0;
    const start = this.parseTimeToMinutes(startTime); const end = start + this.calculateDuration(startTime, endTime);
    const nightStart = 22 * 60; const nightEnd = MINUTES_PER_DAY + 5 * 60;
    let minutes = Math.max(0, Math.min(end, 5 * 60) - start) + Math.max(0, Math.min(end, nightEnd) - Math.max(start, nightStart));
    // Súmula 60, II: only a complete night shift may carry the premium past 5am.
    if (extendAfterFive && start <= nightStart && end > nightEnd) minutes += end - nightEnd;
    return minutes;
  }
  getMonthlyDivisor(payrollSettings = {}) {
    payrollSettings ||= {};
    const weekly = Number(payrollSettings.weeklyHours);
    const minutes = Number(payrollSettings.weeklyMinutes) || 0;
    if (Number.isFinite(weekly) && weekly >= 0 && minutes >= 0 && weekly * 60 + minutes > 0) return (weekly * 60 + minutes) * 5 / 60;
    return Number(payrollSettings.monthlyWorkload) || 0;
  }
  getSettingsForDate(payrollSettings = {}, date) {
    payrollSettings ||= {};
    if (!date || !Array.isArray(payrollSettings.history)) return payrollSettings;
    const eligible = payrollSettings.history.filter((item) => item.effectiveFrom && item.effectiveFrom <= date && (!item.effectiveTo || date < item.effectiveTo));
    if (payrollSettings.effectiveFrom && date >= payrollSettings.effectiveFrom) return payrollSettings;
    return eligible.sort((a, b) => b.effectiveFrom.localeCompare(a.effectiveFrom))[0] || [...payrollSettings.history].sort((a, b) => a.effectiveFrom.localeCompare(b.effectiveFrom))[0] || payrollSettings;
  }
  getHourlyRate(payrollSettings = {}) { const salary = Number(payrollSettings?.salary); const divisor = this.getMonthlyDivisor(payrollSettings); return salary > 0 && divisor > 0 ? salary / divisor : 0; }
  getNightEquivalentMinutes(nightMinutes) { return Math.max(0, Number(nightMinutes) || 0) * (60 / 52.5); }
  isContractMinute(dateKey, minute, workSchedule, payrollSettings) {
    const settings = this.getSettingsForDate(payrollSettings, dateKey);
    if (this.getOvertimeMultiplier(dateKey, workSchedule, { ...settings, overtimePercent: 65, holidayOvertimePercent: 100 }) === 2) return false;
    const current = this.getDateParts(dateKey).value;
    const names = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
    for (const offset of [0, -1]) {
      const date = new Date(current.getFullYear(), current.getMonth(), current.getDate() + offset);
      const key = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
      const schedule = this.getSettingsForDate(workSchedule, key); const day = names[date.getDay()];
      if (!schedule?.workDays?.includes(day)) continue;
      const daily = schedule.dailySchedules?.[day] || schedule;
      if (!this.isValidTime(daily.startTime) || !this.isValidTime(daily.endTime)) continue;
      const start = this.parseTimeToMinutes(daily.startTime); let end = this.parseTimeToMinutes(daily.endTime); if (end <= start) end += MINUTES_PER_DAY;
      const testMinute = minute - offset * MINUTES_PER_DAY;
      if (testMinute >= start && testMinute < end) return true;
    }
    return false;
  }
  calculateEntrySegments(entry, payrollSettings, workSchedule = null) {
    if (!this.isValidTime(entry.startTime) || !this.isValidTime(entry.endTime)) {
      const settings = this.getSettingsForDate(payrollSettings, entry.date);
      const durationMinutes = entry.durationMinutes || 0;
      const multiplier = this.getOvertimeMultiplier(entry.date, workSchedule, settings);
      const isRestRate = this.getOvertimeMultiplier(entry.date, workSchedule, { ...settings, overtimePercent: 65, holidayOvertimePercent: 100 }) === 2;
      return [{ ...entry, durationMinutes, nightMinutes: 0, multiplier, isRestRate, nightPay: 0, pay: this.calculateOvertimePay(durationMinutes, entry.date, settings, 0, workSchedule) }];
    }
    const start = this.parseTimeToMinutes(entry.startTime); const duration = this.calculateDuration(entry.startTime, entry.endTime);
    this.calculateWorkedMinutes(entry.startTime, entry.endTime, entry.breakStart, entry.breakEnd);
    const pauseStart = entry.breakStart ? (this.parseTimeToMinutes(entry.breakStart) - start + MINUTES_PER_DAY) % MINUTES_PER_DAY : -1;
    const pauseEnd = pauseStart < 0 ? -1 : pauseStart + this.calculateDuration(entry.breakStart, entry.breakEnd);
    const nightTotal = this.calculateEntryNightMinutes(entry, workSchedule, payrollSettings);
    let ordinaryNight = 0;
    for (let offset = 0; offset < duration; offset += 1) {
      if (offset >= pauseStart && offset < pauseEnd) continue;
      const minute = (start + offset) % MINUTES_PER_DAY;
      if (minute < 300 || minute >= 1320) ordinaryNight += 1;
    }
    let extensionLeft = Math.max(0, nightTotal - ordinaryNight);
    const groups = []; const initial = this.getDateParts(entry.date).value;
    for (let offset = 0; offset < duration; offset += 1) {
      if (offset >= pauseStart && offset < pauseEnd) continue;
      const absolute = start + offset; const date = new Date(initial.getFullYear(), initial.getMonth(), initial.getDate() + Math.floor(absolute / MINUTES_PER_DAY));
      const dateKey = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
      const minute = absolute % MINUTES_PER_DAY; let night = minute < 300 || minute >= 1320;
      if (!night && extensionLeft > 0 && absolute >= (start === 300 ? 300 : MINUTES_PER_DAY + 300)) { night = true; extensionLeft -= 1; }
      const formatMinute = (value) => `${String(Math.floor((value % MINUTES_PER_DAY) / 60)).padStart(2, '0')}:${String(value % 60).padStart(2, '0')}`;
      const isNormal = Boolean(entry.classifyNormal && this.isContractMinute(dateKey, minute, workSchedule, payrollSettings));
      let group = groups.at(-1);
      if (!group || group.date !== dateKey || group.isNormal !== isNormal) { group = { date: dateKey, isNormal, durationMinutes: 0, nightMinutes: 0, startTime: formatMinute(minute) }; groups.push(group); }
      group.endTime = formatMinute(minute + 1); group.durationMinutes += 1; if (night) group.nightMinutes += 1;
    }
    return groups.map((group) => {
      const settings = this.getSettingsForDate(payrollSettings, group.date);
      const multiplier = this.getOvertimeMultiplier(group.date, workSchedule, settings);
      const isRestRate = this.getOvertimeMultiplier(group.date, workSchedule, { ...settings, overtimePercent: 65, holidayOvertimePercent: 100 }) === 2;
      const nightPay = group.isNormal ? (this.getNightEquivalentMinutes(group.nightMinutes) * (1 + Number(settings.nightAdditionalPercent ?? 20) / 100) - group.nightMinutes) / 60 * this.getHourlyRate(settings) : this.calculateOvertimePay(0, group.date, settings, group.nightMinutes, workSchedule);
      const pay = group.isNormal ? nightPay : this.calculateOvertimePay(group.durationMinutes, group.date, settings, group.nightMinutes, workSchedule);
      return { ...entry, ...group, multiplier: group.isNormal ? 1 : multiplier, isRestRate: group.isNormal ? false : isRestRate, nightPay, pay, _segment: true };
    });
  }
  calculateOvertimePay(durationMinutes, date, payrollSettings, nightMinutes = 0, workSchedule = null) {
    payrollSettings = this.getSettingsForDate(payrollSettings, date);
    const hourlyRate = this.getHourlyRate(payrollSettings); if (!hourlyRate) return 0;
    const multiplier = this.getOvertimeMultiplier(date, workSchedule, payrollSettings);
    const nightHours = this.getNightEquivalentMinutes(nightMinutes) / 60;
    const percentage = Number(payrollSettings?.nightAdditionalPercent ?? 20) / 100;
    // Night pay is the difference from the clock-time overtime already included.
    const nightAdjustment = (nightHours * (1 + percentage) - Math.max(0, Number(nightMinutes) || 0) / 60) * hourlyRate * multiplier;
    return (durationMinutes / 60) * hourlyRate * multiplier + nightAdjustment;
  }
  isNormalWorkday(date, schedule, payrollSettings = null) {
    schedule = this.getSettingsForDate(schedule, date);
    if (!schedule?.workDays?.length || this.isHoliday(date, this.getSettingsForDate(payrollSettings, date))) return false;
    const { value } = this.getDateParts(date);
    const names = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
    return schedule.workDays.includes(names[value.getDay()]);
  }
  overlapsNormalSchedule(startTime, endTime, schedule) {
    if (!schedule?.startTime || !schedule?.endTime) return false;
    const candidateStart = this.parseTimeToMinutes(startTime); const candidateEnd = candidateStart + this.calculateDuration(startTime, endTime);
    const normalStart = this.parseTimeToMinutes(schedule.startTime); const rawNormalEnd = this.parseTimeToMinutes(schedule.endTime); const normalEnd = rawNormalEnd > normalStart ? rawNormalEnd : rawNormalEnd + MINUTES_PER_DAY;
    return candidateStart < normalEnd && normalStart < candidateEnd;
  }
  formatDuration(durationMinutes) {
    if (!Number.isInteger(durationMinutes) || durationMinutes < 0) throw new Error('Duração inválida.');
    return `${Math.floor(durationMinutes / 60)}h${String(durationMinutes % 60).padStart(2, '0')}`;
  }
  hasOverlap(candidate, existingEntries, ignoredEntryId = null) {
    const candidateRange = this.getRange(candidate);
    return existingEntries.some((entry) => entry.status === 'active' && entry.id !== ignoredEntryId && this.rangesOverlap(candidateRange, this.getRange(entry)));
  }
  sumDurations(entries) {
    return entries.filter((entry) => entry.status === 'active').reduce((total, entry) => {
      if (!Number.isInteger(entry.durationMinutes) || entry.durationMinutes < 0) throw new Error('Duração inválida.');
      return total + entry.durationMinutes;
    }, 0);
  }
  getRange(entry) {
    const start = dateToMinuteOffset(entry.date) + this.parseTimeToMinutes(entry.startTime); const duration = this.calculateDuration(entry.startTime, entry.endTime);
    return { start, end: start + duration };
  }
  rangesOverlap(left, right) { return left.start < right.end && right.start < left.end; }
}
