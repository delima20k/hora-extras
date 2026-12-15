import { assertTime, assertWorkDays } from '../utils/validators.js';

export function calculateContractWorkload(schedule) {
  const start = assertTime(schedule.startTime, 'Horário de entrada');
  const end = assertTime(schedule.endTime, 'Horário de saída');
  const days = assertWorkDays(schedule.workDays);
  if (schedule.breakDurationMinutes === '' || schedule.breakDurationMinutes == null) throw new Error('Informe o intervalo normal em minutos.');
  const interval = Number(schedule.breakDurationMinutes);
  if (!Number.isInteger(interval) || interval < 0) throw new Error('Informe um intervalo normal válido em minutos.');
  const minutes = (value) => Number(value.slice(0, 2)) * 60 + Number(value.slice(3));
  const weekly = days.reduce((sum, day) => {
    const daily = schedule.dailySchedules?.[day] || { startTime: start, endTime: end, breakDurationMinutes: interval };
    const dayStart = assertTime(daily.startTime, 'Entrada diária'); const dayEnd = assertTime(daily.endTime, 'Saída diária');
    const pause = Number(daily.breakDurationMinutes);
    if (daily.breakDurationMinutes === '' || daily.breakDurationMinutes == null || !Number.isInteger(pause) || pause < 0) throw new Error('Informe um intervalo normal válido em minutos.');
    const duration = (minutes(dayEnd) - minutes(dayStart) + 1440) % 1440;
    if (!duration) throw new Error('Informe horários normais de entrada e saída diferentes.');
    if (pause >= duration) throw new Error('O intervalo deve ser menor que a jornada diária.');
    return sum + duration - pause;
  }, 0);
  return { weeklyHours: Math.floor(weekly / 60), weeklyMinutes: weekly % 60, monthlyWorkload: weekly * 5 / 60 };
}
