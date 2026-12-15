import { Employee } from '../models/Employee.js';
import { PayrollSettings } from '../models/PayrollSettings.js';
import { WorkSchedule } from '../models/WorkSchedule.js';
import { PRIMARY_EMPLOYEE_KEY } from '../utils/constants.js';
import { avatarToStored } from '../services/AvatarStorage.js';
import { calculateContractWorkload } from '../services/ContractWorkload.js';

export class ProfileRepository {
  constructor(database) { this.database = database; }
  async loadPrimary() {
    return this.database.runTransaction(['employees', 'workSchedules', 'payrollSettings', 'appSettings'], 'readonly', async (tx) => {
      const setting = await tx.get('appSettings', PRIMARY_EMPLOYEE_KEY); if (!setting?.value) return null;
      const employee = await tx.get('employees', setting.value); if (!employee) return null;
      const [schedules, payrollSettings] = await Promise.all([tx.getByIndex('workSchedules', 'employeeId', employee.id), tx.getByIndex('payrollSettings', 'employeeId', employee.id)]);
      return { employee, workSchedule: schedules[0] || null, payrollSettings: payrollSettings[0] || null };
    });
  }
  async saveProfileBundle(data) {
    // Convert before the transaction: awaiting Blob IO during IndexedDB work can close it.
    const primaryBefore = data.avatar === undefined ? await this.loadPrimary() : null;
    const convertedAvatar = await avatarToStored(data.avatar === undefined ? primaryBefore?.employee?.avatar : data.avatar);
    return this.database.runTransaction(['employees', 'workSchedules', 'payrollSettings', 'appSettings'], 'readwrite', async (tx) => {
      const primary = await tx.get('appSettings', PRIMARY_EMPLOYEE_KEY); const existing = primary?.value ? await tx.get('employees', primary.value) : null;
      const avatar = data.avatar !== undefined ? convertedAvatar : existing && existing.id === primaryBefore?.employee?.id && existing.updatedAt === primaryBefore.employee.updatedAt ? convertedAvatar : existing?.avatar;
      const employee = existing ? new Employee(existing).update({ name: data.name, notes: data.notes, avatar }) : new Employee({ name: data.name, notes: data.notes, avatar: avatar ?? null });
      const schedules = await tx.getByIndex('workSchedules', 'employeeId', employee.id); const payrolls = await tx.getByIndex('payrollSettings', 'employeeId', employee.id);
      const previousSchedule = schedules[0] ? new WorkSchedule(schedules[0]) : null;
      const previousPayroll = payrolls[0] ? new PayrollSettings(payrolls[0]) : null;
      const requested = { ...data.payrollSettings, employeeId: employee.id };
      if (requested.workloadMode === 'automatic') Object.assign(requested, calculateContractWorkload(data.workSchedule));
      const changedPayBasis = previousPayroll && ['salary', 'workloadMode', 'weeklyHours', 'weeklyMinutes', 'nightAdditionalPercent', 'overtimePercent', 'holidayOvertimePercent', 'stateHolidays', 'municipalHolidays'].some((key) => String(previousPayroll[key]) !== String(requested[key] ?? previousPayroll[key]));
      const scheduleData = data.workSchedule;
      const candidateSchedule = previousSchedule ? previousSchedule.update(scheduleData) : null;
      const changedSchedule = previousSchedule && ['workDays', 'restDays', 'startTime', 'endTime', 'breakDurationMinutes', 'dailySchedules', 'shiftType'].some((key) => JSON.stringify(previousSchedule[key]) !== JSON.stringify(candidateSchedule[key]));
      const effectiveFrom = requested.effectiveFrom;
      if (changedSchedule && (!effectiveFrom || effectiveFrom < previousSchedule.effectiveFrom)) throw new Error('A nova vigência da jornada não pode ser anterior à jornada atual.');
      const scheduleHistory = changedSchedule && effectiveFrom > previousSchedule.effectiveFrom ? [...previousSchedule.history, { ...previousSchedule.toObject(), history: undefined, effectiveTo: effectiveFrom }] : (previousSchedule?.history || []);
      const schedule = previousSchedule ? previousSchedule.update({ ...scheduleData, history: scheduleHistory, effectiveFrom: changedSchedule ? effectiveFrom : previousSchedule.effectiveFrom }) : new WorkSchedule({ ...scheduleData, employeeId: employee.id, effectiveFrom: effectiveFrom || '1900-01-01' });
      if (changedPayBasis && (!requested.effectiveFrom || requested.effectiveFrom < previousPayroll.effectiveFrom)) throw new Error('A nova vigência não pode ser anterior à configuração atual.');
      const history = changedPayBasis && effectiveFrom > previousPayroll.effectiveFrom ? [...previousPayroll.history, { effectiveFrom: previousPayroll.effectiveFrom, effectiveTo: requested.effectiveFrom, salary: previousPayroll.salary, workloadMode: previousPayroll.workloadMode, weeklyHours: previousPayroll.weeklyHours, weeklyMinutes: previousPayroll.weeklyMinutes, monthlyWorkload: previousPayroll.monthlyWorkload, nightAdditionalPercent: previousPayroll.nightAdditionalPercent, overtimePercent: previousPayroll.overtimePercent, holidayOvertimePercent: previousPayroll.holidayOvertimePercent, stateHolidays: previousPayroll.stateHolidays, municipalHolidays: previousPayroll.municipalHolidays }] : (previousPayroll?.history || []);
      const payroll = previousPayroll ? previousPayroll.update({ ...requested, effectiveFrom: changedPayBasis ? effectiveFrom : previousPayroll.effectiveFrom, history }) : new PayrollSettings(requested);
      await tx.put('employees', employee.toObject()); await tx.put('workSchedules', schedule.toObject()); await tx.put('payrollSettings', payroll.toObject()); await tx.put('appSettings', { key: PRIMARY_EMPLOYEE_KEY, value: employee.id });
      return { employee: employee.toObject(), workSchedule: schedule.toObject(), payrollSettings: payroll.toObject() };
    });
  }
}
