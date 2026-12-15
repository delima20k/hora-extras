const MARKER = 'avatar-arraybuffer-v1';

export const isStoredAvatar = (value) => value?.format === MARKER && Object.prototype.toString.call(value.data) === '[object ArrayBuffer]' && typeof value.type === 'string';
export const avatarToBlob = (value) => value instanceof Blob ? value : isStoredAvatar(value) ? new Blob([value.data], { type: value.type }) : null;

export async function avatarToStored(value) {
  if (!(value instanceof Blob)) return value;
  const data = typeof value.arrayBuffer === 'function' ? await value.arrayBuffer() : await new Promise((resolve, reject) => {
    const reader = new FileReader(); reader.onload = () => resolve(reader.result); reader.onerror = () => reject(reader.error || new Error('Não foi possível ler a imagem.')); reader.readAsArrayBuffer(value);
  });
  return { format: MARKER, type: value.type, data };
}
