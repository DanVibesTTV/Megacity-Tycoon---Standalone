// Streamer Mode secrets: the Lumia API key and the Twitch logins (streamer and bot account).
// Encrypted with Electron's safeStorage (Windows: DPAPI for this Windows user, macOS: Keychain,
// Linux: the desktop's keyring) in streamer-secrets.json in the app-data folder. The file holds
// only encrypted blobs, never plain text.
//
// Where the system offers no real encryption (Linux without a keyring: safeStorage falls back to
// a fixed "basic_text" key), nothing is written to disk: secrets are kept for this run only and
// the Streamer Mode tab says so.
//
// Never log a secret or the file's contents.

import { readFileSync, writeFileSync, mkdirSync, renameSync, rmSync } from 'node:fs';
import { dirname } from 'node:path';

export class SecretStore {
  // safeStorage: Electron's (or a test double with isEncryptionAvailable/encryptString/decryptString).
  constructor({ file, safeStorage, platform = process.platform }) {
    this.file = file;
    this.safe = safeStorage;
    this.platform = platform;
    this.memory = new Map();   // name → plain value (always the source of truth while running)
    this.loaded = false;
  }

  // Encryption the system really offers (not Linux's fixed-key fallback).
  get secure() {
    try {
      if (!this.safe?.isEncryptionAvailable?.()) return false;
      if (this.platform === 'linux') {
        const backend = this.safe.getSelectedStorageBackend?.();
        if (!backend || backend === 'basic_text' || backend === 'unknown') return false;
      }
      return true;
    } catch { return false; }
  }

  #load() {
    if (this.loaded) return;
    this.loaded = true;
    if (!this.secure) return;
    let raw;
    try { raw = JSON.parse(readFileSync(this.file, 'utf8')); } catch { return; }
    for (const [name, blob] of Object.entries(raw?.items ?? {})) {
      try { this.memory.set(name, this.safe.decryptString(Buffer.from(String(blob), 'base64'))); } catch { /* another user's or a damaged entry: skip */ }
    }
  }

  #save() {
    if (!this.secure) return;
    const items = {};
    for (const [name, value] of this.memory) items[name] = this.safe.encryptString(value).toString('base64');
    try {
      if (!Object.keys(items).length) { rmSync(this.file, { force: true }); return; }
      mkdirSync(dirname(this.file), { recursive: true });
      const tmp = `${this.file}.tmp`;
      writeFileSync(tmp, JSON.stringify({ v: 1, items }), { mode: 0o600 });
      renameSync(tmp, this.file);
    } catch (err) {
      console.error('[streamer] could not save the encrypted secrets file:', err.code ?? 'error');
    }
  }

  get(name) { this.#load(); return this.memory.get(name) ?? null; }
  has(name) { return this.get(name) != null; }

  set(name, value) {
    this.#load();
    if (value == null || value === '') this.memory.delete(name);
    else this.memory.set(name, String(value));
    this.#save();
  }

  // JSON values (Twitch logins).
  getJson(name) { try { const v = this.get(name); return v ? JSON.parse(v) : null; } catch { return null; } }
  setJson(name, value) { this.set(name, value == null ? null : JSON.stringify(value)); }
}
