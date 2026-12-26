import { readMigratedStorage } from './logic.js';

export const STORAGE_KEY = 'pera_data_v1';
export const LEGACY_STORAGE_KEY = 'stdynt_data_v1';

export const localDay = (d = new Date()) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

export const readSavedBackup = (storage = localStorage) =>
  readMigratedStorage(storage, STORAGE_KEY, LEGACY_STORAGE_KEY);

export const prepareBackupPayload = (raw, day = localDay()) => {
  if (typeof raw !== 'string' || !raw.trim()) return null;
  try {
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return JSON.stringify({ ...parsed, exportedAt: day }, null, 2);
    }
  } catch {
  }
  return raw;
};

export const downloadBackup = (text, prefix = 'pera-backup', day = localDay()) => {
  const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = `${prefix}-${day}.json`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
};
