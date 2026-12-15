export class ExternalBackupService {
  constructor(database, backup) { this.database = database; this.backup = backup; this.directory = null; this.pending = Promise.resolve(); this.onStatus = () => {}; }
  async load() { this.directory = (await this.database.getById('appSettings', 'externalBackupDirectory'))?.value || null; }
  async choose() {
    if (typeof window.showDirectoryPicker !== 'function') throw new Error('Este navegador não permite selecionar pastas. Use Fazer backup.');
    const handle = await window.showDirectoryPicker({ mode: 'readwrite' });
    if (await handle.requestPermission({ mode: 'readwrite' }) !== 'granted') throw new Error('Permissão de escrita na pasta não concedida.');
    await this.database.update('appSettings', { key: 'externalBackupDirectory', value: handle });
    this.directory = handle; await this.writeCopy();
  }
  schedule() {
    this.pending = this.pending.then(() => this.writeCopy()).catch((error) => { this.onStatus(`Backup automático não realizado: ${error.message}. Faça um backup manual.`); });
  }
  async writeCopy() {
    if (!this.directory) return;
    if (await this.directory.queryPermission({ mode: 'readwrite' }) !== 'granted') { this.onStatus('A pasta de backup precisa de nova autorização. Use o backup manual ou selecione a pasta novamente.'); return; }
    const snapshot = await this.backup.export();
    let file; let name;
    for (let attempt = 0; attempt < 5; attempt += 1) {
      const unique = globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random().toString(36).slice(2)}`;
      name = `horas-extras-${new Date().toISOString().replace(/[:.]/g, '-')}-${unique}.json`;
      try { await this.directory.getFileHandle(name); } catch (error) { if (error.name !== 'NotFoundError') throw error; file = await this.directory.getFileHandle(name, { create: true }); break; }
    }
    if (!file) throw new Error('Não foi possível criar um nome de arquivo novo.');
    const writer = await file.createWritable();
    try { await writer.write(JSON.stringify(snapshot)); await writer.close(); }
    catch (error) { await writer.abort().catch(() => {}); throw error; }
    this.onStatus(`Cópia externa salva: ${name}`);
  }
}
