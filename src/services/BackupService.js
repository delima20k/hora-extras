import { avatarToBlob, avatarToStored } from './AvatarStorage.js';

const BACKUP_VERSION = 1;
const STORES = ['employees', 'workSchedules', 'payrollSettings', 'overtimeEntries', 'payrollClosures', 'appSettings'];

const encodeValue = async (value) => {
  if (!(value instanceof Blob)) return value;
  const bytes = new Uint8Array((await avatarToStored(value)).data);
  let binary = ''; bytes.forEach((byte) => { binary += String.fromCharCode(byte); });
  return { __backupBlob: true, type: value.type, data: btoa(binary) };
};
const decodeValue = (value) => value?.__backupBlob ? new Blob([Uint8Array.from(atob(value.data), (c) => c.charCodeAt(0))], { type: value.type }) : value;
const serialize = async (record) => {
  const output = {}; for (const [key, value] of Object.entries(record)) output[key] = await encodeValue(key === 'avatar' ? (avatarToBlob(value) || value) : value); return output;
};
const deserialize = (record) => Object.fromEntries(Object.entries(record).map(([key, value]) => [key, decodeValue(value)]));

export class BackupService {
  constructor(database) { this.database = database; }
  async export() {
    const data = {};
    const snapshot = await this.database.runTransaction(STORES, 'readonly', async (tx) => Promise.all(STORES.map((store) => tx.getAll(store))));
    for (let index = 0; index < STORES.length; index += 1) data[STORES[index]] = await Promise.all(snapshot[index].filter((record) => STORES[index] !== 'appSettings' || record.key !== 'externalBackupDirectory').map(serialize));
    return { format: 'controle-horas-extras-backup', version: BACKUP_VERSION, exportedAt: new Date().toISOString(), data };
  }
  async import(backup) {
    if (!backup || backup.format !== 'controle-horas-extras-backup' || backup.version !== BACKUP_VERSION || !backup.data) throw new Error('Arquivo de backup inválido ou incompatível.');
    if (!STORES.every((store) => Array.isArray(backup.data[store]))) throw new Error('Backup incompleto ou inválido.');
    for (const store of STORES) {
      const keys = new Set();
      for (const record of backup.data[store]) {
        const key = store === 'appSettings' ? record?.key : record?.id;
        if (!record || typeof record !== 'object' || typeof key !== 'string' || !key || keys.has(key)) throw new Error('Backup contém registros inválidos ou duplicados.');
        keys.add(key);
      }
    }
    // Decode before opening the transaction so an invalid file cannot cause a partial restore.
    const decoded = Object.fromEntries(STORES.map((store) => [store, backup.data[store].map(deserialize)]));
    for (const employee of decoded.employees) if (employee.avatar instanceof Blob) employee.avatar = await avatarToStored(employee.avatar);
    const supplied = STORES;
    return this.database.runTransaction(supplied, 'readwrite', async (tx) => {
      let imported = 0; let skipped = 0;
      for (const store of supplied) for (const record of decoded[store]) {
        const key = store === 'appSettings' ? record.key : record.id;
        if (!key || await tx.get(store, key)) { skipped += 1; continue; }
        await tx.add(store, record); imported += 1;
      }
      return { imported, skipped };
    });
  }
}
