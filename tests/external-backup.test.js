import { expect, it, vi } from 'vitest';
import { ExternalBackupService } from '../src/services/ExternalBackupService.js';
import { BackupService } from '../src/services/BackupService.js';
import { DatabaseService } from '../src/services/DatabaseService.js';
import { mkdtemp, readFile, writeFile, readdir, unlink, rmdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

it('cria cópias distintas sem substituir arquivos e informa perda de permissão', async () => {
  const files = new Map(); let permission = 'granted';
  const directory = {
    queryPermission: async () => permission,
    getFileHandle: async (name, options) => {
      if (!files.has(name) && !options?.create) throw new DOMException('Não existe', 'NotFoundError');
      if (!files.has(name)) files.set(name, null);
      return { createWritable: async () => ({ write: async (value) => files.set(name, value), close: async () => {}, abort: async () => {} }) };
    }
  };
  const service = new ExternalBackupService({}, { export: async () => ({ format: 'controle-horas-extras-backup', data: { records: [1] } }) });
  service.directory = directory; const status = vi.fn(); service.onStatus = status;
  await service.writeCopy(); await service.writeCopy(); expect(files.size).toBe(2);
  expect([...files.values()].every((value) => JSON.parse(value).data.records[0] === 1)).toBe(true);
  permission = 'denied'; await service.writeCopy(); expect(files.size).toBe(2); expect(status).toHaveBeenLastCalledWith(expect.stringContaining('autorização'));
});

it('restaura cópia criada na pasta simulada após remoção do banco isolado', async () => {
  const database = new DatabaseService(`backup-externo-teste-${Date.now()}-${Math.random()}`); await database.open();
  await database.add('appSettings', { key: 'registro-teste', value: 'preservado' });
  let fileContents; const directory = { queryPermission: async () => 'granted', getFileHandle: async (_name, options) => { if (!options?.create) throw new DOMException('Não existe', 'NotFoundError'); return { createWritable: async () => ({ write: async (value) => { fileContents = value; }, close: async () => {}, abort: async () => {} }) }; } };
  const backup = new BackupService(database); const external = new ExternalBackupService(database, backup); external.directory = directory;
  await external.writeCopy(); await database.clear('appSettings'); expect(await database.getById('appSettings', 'registro-teste')).toBeUndefined();
  await backup.import(JSON.parse(fileContents)); expect((await database.getById('appSettings', 'registro-teste')).value).toBe('preservado'); database.close();
});

it('restaura arquivo em diretório externo isolado depois de limpar o IndexedDB', async () => {
  const path = await mkdtemp(join(tmpdir(), 'horas-backup-teste-'));
  const database = new DatabaseService(`backup-arquivo-${Date.now()}-${Math.random()}`); await database.open();
  try {
    await database.add('appSettings', { key: 'registro-teste', value: 'externo' });
    const directory = { queryPermission: async () => 'granted', getFileHandle: async (name, options) => { if (!options?.create) { try { await readFile(join(path, name)); } catch (error) { if (error.code === 'ENOENT') throw new DOMException('Não existe', 'NotFoundError'); throw error; } } return { createWritable: async () => ({ write: (value) => writeFile(join(path, name), value), close: async () => {}, abort: async () => {} }) }; } };
    const backup = new BackupService(database); const external = new ExternalBackupService(database, backup); external.directory = directory; await external.writeCopy();
    await database.clear('appSettings'); const [filename] = await readdir(path); const contents = await readFile(join(path, filename), 'utf8'); await backup.import(JSON.parse(contents));
    expect((await database.getById('appSettings', 'registro-teste')).value).toBe('externo');
  } finally { database.close(); for (const filename of await readdir(path)) await unlink(join(path, filename)); await rmdir(path); }
});
