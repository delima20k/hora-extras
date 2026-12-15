import { describe, expect, it } from 'vitest';
import { DatabaseService, requestToPromise } from '../src/services/DatabaseService.js';
import { BackupService } from '../src/services/BackupService.js';
import { avatarToBlob } from '../src/services/AvatarStorage.js';

describe('backup local', () => {
  it('restaura dados após exclusão isolada e não sobrescreve registros existentes', async () => {
    const database = new DatabaseService(); await database.open();
    const id = `backup-test-${Date.now()}`;
    await database.add('employees', { id, name: 'Pessoa fictícia' });
    const service = new BackupService(database); const backup = await service.export();
    await database.delete('employees', id);
    expect((await service.import(backup)).imported).toBeGreaterThan(0);
    expect((await database.getById('employees', id)).name).toBe('Pessoa fictícia');
    await database.update('employees', { id, name: 'Alterado localmente' });
    await service.import(backup);
    expect((await database.getById('employees', id)).name).toBe('Alterado localmente');
    await database.delete('employees', id); database.close();
  });
  it('rejeita arquivo incompleto antes de gravar', async () => {
    const database = new DatabaseService(); const service = new BackupService(database);
    await expect(service.import({ format: 'controle-horas-extras-backup', version: 1, data: { employees: [] } })).rejects.toThrow('incompleto');
  });
  it('recupera todas as coleções após apagar um banco isolado', async () => {
    const name = `backup-isolado-${Date.now()}-${Math.random()}`;
    const db = new DatabaseService(name);
    const records = { employees: { id: 'f', name: 'Fictício' }, workSchedules: { id: 's', employeeId: 'f' }, payrollSettings: { id: 'p', employeeId: 'f', salary: 3000, history: [{ salary: 2000 }] }, overtimeEntries: { id: 'e', employeeId: 'f', date: '2026-01-01' }, payrollClosures: { id: 'c', employeeId: 'f' }, appSettings: { key: 'primaryEmployeeId', value: 'f' } };
    for (const [store, value] of Object.entries(records)) await db.add(store, value);
    const backup = await new BackupService(db).export(); db.close();
    await requestToPromise(indexedDB.deleteDatabase(name));
    const restored = new DatabaseService(name); await new BackupService(restored).import(backup);
    for (const [store, value] of Object.entries(records)) expect(await restored.getAll(store)).toEqual([value]);
    restored.close(); await requestToPromise(indexedDB.deleteDatabase(name));
  });
  it('lê backup antigo com Blob e conserva bytes no novo formato binário', async () => {
    const name = `avatar-backup-${Date.now()}-${Math.random()}`; const db = new DatabaseService(name);
    const empty = Object.fromEntries(['employees', 'workSchedules', 'payrollSettings', 'overtimeEntries', 'payrollClosures', 'appSettings'].map((store) => [store, []]));
    empty.employees.push({ id: 'avatar', name: 'Fictício', avatar: { __backupBlob: true, type: 'image/png', data: 'AQIDBA==' } });
    const service = new BackupService(db); await service.import({ format: 'controle-horas-extras-backup', version: 1, data: empty });
    const employee = await db.getById('employees', 'avatar');
    expect(employee.avatar.format).toBe('avatar-arraybuffer-v1'); expect([...new Uint8Array(employee.avatar.data)]).toEqual([1, 2, 3, 4]);
    expect(avatarToBlob(employee.avatar).type).toBe('image/png');
    expect((await service.export()).data.employees[0].avatar.data).toBe('AQIDBA==');
    db.close(); await requestToPromise(indexedDB.deleteDatabase(name));
  });
});
