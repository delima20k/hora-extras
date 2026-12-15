import { describe, expect, it } from 'vitest';
import { DatabaseService, requestToPromise } from '../src/services/DatabaseService.js';

describe('atualização do banco local', () => {
  it('preserva registros da versão anterior ao criar índices, sem duplicar ao reabrir', async () => {
    const name = `migration-${Date.now()}-${Math.random()}`;
    const request = indexedDB.open(name, 2);
    request.onupgradeneeded = () => {
      const db = request.result;
      db.createObjectStore('employees', { keyPath: 'id' });
      for (const name of ['workSchedules', 'payrollSettings', 'overtimeEntries']) db.createObjectStore(name, { keyPath: 'id' }).createIndex('employeeId', 'employeeId');
      db.createObjectStore('appSettings', { keyPath: 'key' });
      request.transaction.objectStore('employees').add({ id: 'teste', name: 'Pessoa fictícia' });
      request.transaction.objectStore('overtimeEntries').add({ id: 'e1', employeeId: 'teste', date: '2026-01-01' });
    };
    const old = await requestToPromise(request); old.close();
    const db = new DatabaseService(name); await db.open();
    expect(await db.getAll('employees')).toEqual([{ id: 'teste', name: 'Pessoa fictícia' }]);
    expect(await db.getByIndex('overtimeEntries', 'employeeId_date', ['teste', '2026-01-01'])).toHaveLength(1);
    db.close(); await db.open(); expect(await db.getAll('overtimeEntries')).toHaveLength(1); db.close();
    await requestToPromise(indexedDB.deleteDatabase(name));
  });
});
