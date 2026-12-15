import { parseSalary } from '../utils/validators.js';

export class ProfileController {
  constructor({ profileRepository, imageService, onSaved }) {
    this.profileRepository = profileRepository;
    this.imageService = imageService;
    this.onSaved = onSaved;
    this.pendingAvatar = undefined;
    this.previewUrl = null;
  }

  async handleFile(file, image, status) {
    try {
      if (!file) return;
      const blob = await this.imageService.process(file);
      this.pendingAvatar = blob;
      this.imageService.revokePreview(this.previewUrl);
      this.previewUrl = this.imageService.createPreview(blob);
      image.src = this.previewUrl;
      status.textContent = 'Imagem pronta para salvar.';
      status.className = 'form-status success';
      status.setAttribute('role', 'status');
    } catch (error) {
      status.textContent = error.message;
      status.className = 'form-status error';
      status.setAttribute('role', 'alert');
    }
  }

  async submit(values, submitButton, status) {
    if (submitButton.disabled) return;
    submitButton.disabled = true;
    status.textContent = 'Salvando perfil...';
    status.className = 'form-status loading';
    status.setAttribute('role', 'status');
    try {
      const result = await this.profileRepository.saveProfileBundle({
        name: values.name,
        notes: values.notes,
        avatar: this.pendingAvatar,
        workSchedule: { workDays: values.workDays, restDays: values.restDays || [], startTime: values.startTime, endTime: values.endTime, breakDurationMinutes: values.breakDurationMinutes, dailySchedules: values.dailySchedules || {}, shiftType: values.shiftType || 'mixed' },
        payrollSettings: { salary: parseSalary(values.salary), payrollClosingDay: values.payrollClosingDay, invalidClosingDayStrategy: values.invalidClosingDayStrategy, workloadMode: values.workloadMode, weeklyHours: values.weeklyHours, weeklyMinutes: values.weeklyMinutes, nightAdditionalPercent: values.nightAdditionalPercent, overtimePercent: values.overtimePercent, holidayOvertimePercent: values.holidayOvertimePercent, stateHolidays: values.stateHolidays, municipalHolidays: values.municipalHolidays, effectiveFrom: values.effectiveFrom }
      });
      await new Promise((resolve) => setTimeout(resolve, 2000));
      this.pendingAvatar = undefined;
      this.imageService.revokePreview(this.previewUrl);
      this.previewUrl = null;
      await this.onSaved(result);
      status.textContent = 'Perfil atualizado com sucesso.';
      status.className = 'form-status success';
      status.setAttribute('role', 'status');
    } catch (error) {
      status.textContent = error.message || 'Não foi possível salvar o perfil.';
      status.className = 'form-status error';
      status.setAttribute('role', 'alert');
    } finally {
      submitButton.disabled = false;
    }
  }

  destroy() {
    this.imageService.revokePreview(this.previewUrl);
    this.previewUrl = null;
  }
}
