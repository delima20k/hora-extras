import { NavigationController } from '../controllers/NavigationController.js';
import { ProfileController } from '../controllers/ProfileController.js';
import { CalendarController } from '../controllers/CalendarController.js';
import { DayController } from '../controllers/DayController.js';
import { TotalController } from '../controllers/TotalController.js';
import { EmployeeRepository } from '../repositories/EmployeeRepository.js';
import { PayrollSettingsRepository } from '../repositories/PayrollSettingsRepository.js';
import { ProfileRepository } from '../repositories/ProfileRepository.js';
import { WorkScheduleRepository } from '../repositories/WorkScheduleRepository.js';
import { OvertimeEntryRepository } from '../repositories/OvertimeEntryRepository.js';
import { PayrollClosureRepository } from '../repositories/PayrollClosureRepository.js';
import { DatabaseService } from '../services/DatabaseService.js';
import { DateService } from '../services/DateService.js';
import { CalendarService } from '../services/CalendarService.js';
import { TimeCalculationService } from '../services/TimeCalculationService.js';
import { PayrollPeriodService } from '../services/PayrollPeriodService.js';
import { PayrollClosureService } from '../services/PayrollClosureService.js';
import { ImageService } from '../services/ImageService.js';
import { PwaService } from '../services/PwaService.js';
import { StorageService } from '../services/StorageService.js';
import { BackupService } from '../services/BackupService.js';
import { ExternalBackupService } from '../services/ExternalBackupService.js';
import { avatarToBlob } from '../services/AvatarStorage.js';
import { SidebarView } from '../views/SidebarView.js';
import { LayoutView } from '../views/LayoutView.js';
import { button, element } from '../utils/dom.js';
import { ROUTES } from '../utils/constants.js';

const focusableSelector = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

export class App {
  constructor(root) {
    this.root = root;
    this.database = new DatabaseService();
    this.storage = new StorageService();
    this.dateService = new DateService();
    this.imageService = new ImageService();
    const period = this.dateService.currentPeriod();
    this.state = { currentRoute: 'today', selectedMonth: period.month, selectedYear: period.year, selectedDate: null, employee: null, workSchedule: null, payrollSettings: null, sidebarOpen: false, avatarUrl: null };
    this.initialized = false;
    this.lastFocusedElement = null;
  }

  async initialize() {
    if (this.initialized) return;
    this.initialized = true;
    this.root.textContent = 'Carregando aplicativo...';
    try {
      const savedPeriod = this.storage.get('selectedPeriod');
      if (savedPeriod?.month && savedPeriod?.year) Object.assign(this.state, { selectedMonth: savedPeriod.month, selectedYear: savedPeriod.year, selectedDate: savedPeriod.selectedDate || null });
      await this.database.open();
      this.backup = new BackupService(this.database);
      this.externalBackup = new ExternalBackupService(this.database, this.backup);
      await this.externalBackup.load();
      this.externalBackup.onStatus = (message) => { this.state.externalBackupStatus = message; const status = document.getElementById('external-backup-status'); if (status) status.textContent = message; };
      this.database.onMutation = (stores) => { if (stores.some((store) => store !== 'appSettings')) this.externalBackup.schedule(); };
      this.repositories = {
        employee: new EmployeeRepository(this.database),
        workSchedule: new WorkScheduleRepository(this.database),
        payroll: new PayrollSettingsRepository(this.database),
        profile: new ProfileRepository(this.database),
        overtimeEntry: new OvertimeEntryRepository(this.database),
        payrollClosure: new PayrollClosureRepository(this.database)
      };
      const loaded = await this.repositories.profile.loadPrimary();
      if (loaded) Object.assign(this.state, loaded);
      this.updateAvatarUrl();

      this.layout = new LayoutView(this.root);
      this.layout.render(() => this.toggleMenu());
      this.sidebar = new SidebarView();
      this.profileController = new ProfileController({
        profileRepository: this.repositories.profile,
        imageService: this.imageService,
        onSaved: async (bundle) => {
          Object.assign(this.state, bundle);
          this.updateAvatarUrl();
          this.refreshChrome();
          if (this.state.currentRoute === 'total') await this.totalController.refresh();
          this.navigation?.navigate('today');
        }
      });
      this.calendarController = new CalendarController({
        state: this.state,
        storage: this.storage,
        entryRepository: this.repositories.overtimeEntry,
        calendarService: new CalendarService(() => this.dateService.now()),
        onDaySelected: () => this.navigation.navigate('day')
      });
      const timeCalculationService = new TimeCalculationService(); const payrollPeriodService = new PayrollPeriodService(); const payrollClosureService = new PayrollClosureService({ payrollPeriodService, timeCalculationService });
      this.totalController = new TotalController({ state: this.state, entryRepository: this.repositories.overtimeEntry, closureRepository: this.repositories.payrollClosure, timeCalculationService, payrollPeriodService, payrollClosureService, dateService: this.dateService, onAdd: () => this.navigation.navigate('today') });
      this.dayController = new DayController({
        state: this.state,
        dateService: this.dateService,
        entryRepository: this.repositories.overtimeEntry,
        timeCalculationService,
        closureRepository: this.repositories.payrollClosure,
        payrollPeriodService,
        payrollClosureService,
        onEntriesChanged: () => {
          void this.calendarController.render();
          if (this.state.currentRoute === 'total') void this.totalController.refresh();
        }
      });
      this.navigation = new NavigationController({
        layout: this.layout,
        state: this.state,
        dateService: this.dateService,
        onNavigate: () => {
          const wasOpen = this.state.sidebarOpen;
          this.closeMenu({ restoreFocus: false });
          this.renderSidebar();
          if (wasOpen) this.layout.refs.main.focus();
        },
        calendarController: this.calendarController,
        dayController: this.dayController,
        totalController: this.totalController,
        profileActions: {
          onSubmit: (...args) => this.profileController.submit(...args),
          onFileChange: (...args) => this.profileController.handleFile(...args),
          onBackup: (status) => this.exportBackup(status),
          onChooseBackupDirectory: async (status) => { try { await this.externalBackup.choose(); status.textContent = 'Pasta autorizada; cópia externa criada.'; } catch (error) { if (error.name !== 'AbortError') status.textContent = error.message || 'Não foi possível selecionar a pasta.'; } },
          onRestore: (file, status) => this.restoreBackup(file, status)
        }
      });
      this.handleOverlayClick = () => this.closeMenu();
      this.handleKeyDown = (event) => this.onKeyDown(event);
      this.handleHashChange = () => this.navigation.render();
      this.layout.refs.overlay.addEventListener('click', this.handleOverlayClick);
      document.addEventListener('keydown', this.handleKeyDown);
      window.addEventListener('hashchange', this.handleHashChange);

      this.pwa = new PwaService(this.storage);
      void this.pwa.register();
      void this.pwa.isStoragePersisted().then(async (persisted) => {
        this.state.storagePersistent = persisted || await this.pwa.persistStorage();
        const notice = document.getElementById('storage-persistence-status');
        if (notice && this.state.storagePersistent) notice.textContent = 'Armazenamento persistente concedido. Guarde também um backup externo.';
      });
      this.pwa.listen((options) => this.renderInstallCard(options));
      const initialRoute = this.navigation.routeFromHash();
      if (!window.location.hash || initialRoute !== window.location.hash.slice(1)) history.replaceState(null, '', '#today');
      this.navigation.render(initialRoute);
    } catch {
      this.root.replaceChildren(element('section', { className: 'startup-error' }, [element('h1', { text: 'Não foi possível iniciar o aplicativo.' }), element('p', { text: 'Tente fechar e abrir novamente.' })]));
    }
  }

  updateAvatarUrl() {
    if (this.state.avatarUrl) this.imageService.revokePreview(this.state.avatarUrl);
    const avatar = avatarToBlob(this.state.employee?.avatar);
    this.state.avatarUrl = avatar ? this.imageService.createPreview(avatar) : null;
  }

  renderSidebar() { this.sidebar.render(this.layout.refs.sidebar, this.state, (route) => this.navigation.navigate(route)); }
  refreshChrome() { this.layout.updateHeader(this.state.currentRoute === 'day' ? 'Dia' : (ROUTES[this.state.currentRoute] || ROUTES.today), this.state.employee, this.state.avatarUrl); this.renderSidebar(); }
  toggleMenu() { this.state.sidebarOpen ? this.closeMenu() : this.openMenu(); }

  openMenu() {
    this.lastFocusedElement = document.activeElement;
    this.state.sidebarOpen = true;
    this.renderSidebar();
    this.layout.setMenuOpen(true);
    const focusFirstItem = () => this.layout.refs.sidebar.querySelector(focusableSelector)?.focus();
    if (typeof requestAnimationFrame === 'function') requestAnimationFrame(focusFirstItem); else setTimeout(focusFirstItem, 0);
  }

  closeMenu({ restoreFocus = true } = {}) {
    if (!this.layout || !this.state.sidebarOpen) return;
    this.state.sidebarOpen = false;
    this.layout.setMenuOpen(false);
    if (restoreFocus && this.lastFocusedElement?.isConnected) this.lastFocusedElement.focus();
    this.lastFocusedElement = null;
  }

  onKeyDown(event) {
    if (event.key === 'Escape' && this.state.sidebarOpen) {
      event.preventDefault();
      this.closeMenu();
      return;
    }
    if (event.key !== 'Tab' || !this.state.sidebarOpen) return;
    const focusable = [...this.layout.refs.sidebar.querySelectorAll(focusableSelector)];
    if (!focusable.length) return;
    const first = focusable[0];
    const last = focusable.at(-1);
    if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
    else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
  }

  renderInstallCard({ platform = 'browser' } = {}) {
    const card = this.layout.refs.install;
    const later = button('Agora não', { className: 'secondary-button', onClick: () => { this.pwa.dismiss(); card.hidden = true; } });
    if (platform === 'ios') {
      const steps = element('ol', { className: 'ios-install-steps' }, [element('li', { text: 'Abra este site no Safari.' }), element('li', { text: 'Toque em Compartilhar.' }), element('li', { text: 'Escolha Adicionar à Tela de Início.' })]);
      card.replaceChildren(element('strong', { text: 'Instalar no iPhone ou iPad' }), element('p', { text: 'O Safari instala apps pela folha de compartilhamento.' }), steps, later);
    } else {
      const install = button('Instalar', { className: 'primary-button', onClick: async () => { const accepted = await this.pwa.install(); if (accepted) card.hidden = true; } });
      card.replaceChildren(element('strong', { text: 'Instalar aplicativo' }), element('p', { text: 'Adicione o Controle de Horas Extras à tela inicial do celular.' }), element('div', { className: 'button-row' }, [install, later]));
    }
    card.hidden = false;
  }
  async exportBackup(status) {
    try {
      const backup = await this.backup.export(); const blob = new Blob([JSON.stringify(backup)], { type: 'application/json' }); const url = URL.createObjectURL(blob); const link = document.createElement('a'); link.href = url; link.download = `horas-extras-backup-${backup.exportedAt.slice(0, 10)}.json`; link.click(); URL.revokeObjectURL(url);
      status.textContent = 'Backup criado. Guarde o arquivo em local seguro.'; status.className = 'form-status success';
    } catch { status.textContent = 'Não foi possível criar o backup.'; status.className = 'form-status error'; }
  }
  async restoreBackup(file, status) {
    try {
      if (!file) return; const backup = JSON.parse(await file.text()); const result = await this.backup.import(backup); const loaded = await this.repositories.profile.loadPrimary(); if (loaded) Object.assign(this.state, loaded); this.updateAvatarUrl(); this.refreshChrome();
      status.textContent = `${result.imported} item(ns) restaurado(s); ${result.skipped} existente(s) preservado(s).`; status.className = 'form-status success';
    } catch (error) { status.textContent = error.message || 'Não foi possível restaurar o backup.'; status.className = 'form-status error'; }
  }

  destroy() {
    if (!this.initialized) return;
    this.closeMenu({ restoreFocus: false });
    this.layout?.refs.overlay.removeEventListener('click', this.handleOverlayClick);
    document.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('hashchange', this.handleHashChange);
    this.dayController?.close();
    this.totalController?.close();
    this.profileController?.destroy();
    this.pwa?.destroy();
    if (this.state.avatarUrl) this.imageService.revokePreview(this.state.avatarUrl);
    this.database.close();
    this.initialized = false;
  }
}
