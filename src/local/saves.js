// Save slot for local games: one autosave (written after every round) and one manual save.
// Uses localStorage in the browser; pass any { getItem, setItem, removeItem } (or null) for tests.

const KEY = 'megacity.saves.v1';
export const SLOTS = ['auto', 'manual'];

function defaultStorage() {
  try { return globalThis.localStorage ?? null; } catch { return null; }
}

export class SaveSlots {
  constructor(storage = defaultStorage()) {
    this.storage = storage;
    this.memory = {};
  }

  #read() {
    if (!this.storage) return this.memory;
    try {
      const v = JSON.parse(this.storage.getItem(KEY) ?? '{}');
      return v && typeof v === 'object' && !Array.isArray(v) ? v : {};
    } catch { return {}; }
  }

  #write(all) {
    if (!this.storage) { this.memory = all; return true; }
    try { this.storage.setItem(KEY, JSON.stringify(all)); return true; } catch (err) { console.warn('[saves] could not save', err); return false; }
  }

  get(slot) { return this.#read()[slot] ?? null; }

  // Newest first: [{ slot, ...save }]
  list() {
    const all = this.#read();
    return SLOTS.filter((s) => all[s]).map((slot) => ({ slot, ...all[slot] })).sort((a, b) => b.savedAt - a.savedAt);
  }

  put(slot, save) {
    const all = this.#read();
    all[slot] = save;
    return this.#write(all);
  }

  remove(slot) {
    const all = this.#read();
    if (!all[slot]) return false;
    delete all[slot];
    return this.#write(all);
  }

  clear() { return this.#write({}); }
}

export function ago(ms, now = Date.now()) {
  const m = Math.max(0, Math.round((now - ms) / 60000));
  if (m < 1) return 'just now';
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 48) return `${h} h ago`;
  return `${Math.round(h / 24)} days ago`;
}
