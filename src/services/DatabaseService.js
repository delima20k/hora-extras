const DB_NAME = 'controle-horas-extras';
const DB_VERSION = 4;
const STORES = ['employees', 'workSchedules', 'payrollSettings', 'overtimeEntries', 'payrollClosures', 'appSettings'];

export const requestToPromise = (request) => new Promise((resolve, reject) => { request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error || new Error('Falha no banco local.')); });
const transactionDone = (transaction) => new Promise((resolve, reject) => { transaction.oncomplete = () => resolve(); transaction.onabort = () => reject(transaction.error || new Error('A operação foi cancelada.')); transaction.onerror = () => reject(transaction.error || new Error('Falha na transação.')); });

export class DatabaseService {
  constructor(name = DB_NAME) { this.db = null; this.name = name; }
  close() { this.db?.close(); this.db = null; }
  async open() {
    if (this.db) return this.db;
    const request = indexedDB.open(this.name, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains('employees')) db.createObjectStore('employees', { keyPath: 'id' });
      for (const name of ['workSchedules', 'payrollSettings', 'overtimeEntries']) {
        if (!db.objectStoreNames.contains(name)) { const store = db.createObjectStore(name, { keyPath: 'id' }); store.createIndex('employeeId', 'employeeId', { unique: false }); }
      }
      if (!db.objectStoreNames.contains('payrollClosures')) { const store = db.createObjectStore('payrollClosures', { keyPath: 'id' }); store.createIndex('employeeId', 'employeeId', { unique: false }); }
      if (!db.objectStoreNames.contains('appSettings')) db.createObjectStore('appSettings', { keyPath: 'key' });
      const entries = request.transaction.objectStore('overtimeEntries');
      if (!entries.indexNames.contains('employeeId_date')) entries.createIndex('employeeId_date', ['employeeId', 'date'], { unique: false });
    };
    this.db = await requestToPromise(request); const opened = this.db; opened.onversionchange = () => { if (this.db === opened) this.close(); }; opened.onclose = () => { if (this.db === opened) this.db = null; }; return this.db;
  }
  async runTransaction(storeNames, mode, callback) {
    await this.open();
    if (!storeNames.every((name) => STORES.includes(name))) throw new Error('Store inexistente.');
    let transaction;
    try { transaction = this.db.transaction(storeNames, mode); }
    catch (error) { if (error.name !== 'InvalidStateError') throw error; this.close(); await this.open(); transaction = this.db.transaction(storeNames, mode); }
    const completed = transactionDone(transaction);
    const api = {
      get: (store, key) => requestToPromise(transaction.objectStore(store).get(key)),
      getAll: (store) => requestToPromise(transaction.objectStore(store).getAll()),
      getByIndex: (store, index, value) => requestToPromise(transaction.objectStore(store).index(index).getAll(value)),
      getByIndexRange: (store, index, range) => requestToPromise(transaction.objectStore(store).index(index).getAll(range)),
      put: (store, value) => requestToPromise(transaction.objectStore(store).put(value)),
      add: (store, value) => requestToPromise(transaction.objectStore(store).add(value)),
      delete: (store, key) => requestToPromise(transaction.objectStore(store).delete(key)),
      clear: (store) => requestToPromise(transaction.objectStore(store).clear())
    };
    try { const result = await callback(api); await completed; if (mode === 'readwrite' && this.onMutation) { try { this.onMutation(storeNames); } catch { /* A committed transaction must not be reported as failed. */ } } return result; }
    catch (error) { try { transaction.abort(); } catch { /* already completed */ } await completed.catch(() => {}); throw error; }
  }
  add(store, data) { return this.runTransaction([store], 'readwrite', (tx) => tx.add(store, data)); }
  getById(store, id) { return this.runTransaction([store], 'readonly', (tx) => tx.get(store, id)); }
  getAll(store) { return this.runTransaction([store], 'readonly', (tx) => tx.getAll(store)); }
  update(store, data) { return this.runTransaction([store], 'readwrite', (tx) => tx.put(store, data)); }
  delete(store, id) { return this.runTransaction([store], 'readwrite', (tx) => tx.delete(store, id)); }
  getByIndex(store, index, value) { return this.runTransaction([store], 'readonly', (tx) => tx.getByIndex(store, index, value)); }
  getByIndexRange(store, index, range) { return this.runTransaction([store], 'readonly', (tx) => tx.getByIndexRange(store, index, range)); }
  clear(store) { return this.runTransaction([store], 'readwrite', (tx) => tx.clear(store)); }
}
