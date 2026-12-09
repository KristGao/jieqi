const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const NAME_MAX = 16;
const BODY_MAX = 400;
const MAX_ENTRIES = 2000;

function countChars(value) {
  return Array.from(value).length;
}

function cleanText(raw, max) {
  const stripped = String(raw == null ? '' : raw)
    .replace(/[<>]/g, '')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!stripped) return { error: '内容是空的。' };
  if (countChars(stripped) > max) return { error: '超过长度限制。' };
  if (/(.)\1{29,}/u.test(stripped)) return { error: '内容看起来不像手记。' };
  return { value: stripped };
}

function hashToken(token) {
  return crypto.createHash('sha256').update(String(token)).digest('hex');
}

function validToken(token) {
  return typeof token === 'string' && /^[a-f0-9]{32,64}$/i.test(token);
}

function sameHash(a, b) {
  const left = Buffer.from(String(a), 'hex');
  const right = Buffer.from(String(b), 'hex');
  if (left.length === 0 || left.length !== right.length) return false;
  return crypto.timingSafeEqual(left, right);
}

function createJournalStore(filePath) {
  const file = filePath;
  fs.mkdirSync(path.dirname(file), { recursive: true });
  let data = { version: 1, entries: [] };

  function load() {
    try {
      const parsed = JSON.parse(fs.readFileSync(file, 'utf8'));
      if (!parsed || !Array.isArray(parsed.entries)) throw new Error('bad shape');
      data = { version: 1, entries: parsed.entries };
    } catch (err) {
      if (err.code !== 'ENOENT') {
        const bad = file + '.bad-' + Date.now();
        try { fs.renameSync(file, bad); } catch (renameErr) { /* keep going */ }
      }
      data = { version: 1, entries: [] };
      persist();
    }
  }

  function persist() {
    const tmp = file + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(data, null, 2));
    fs.renameSync(tmp, file);
  }

  function toPublic(entry, tokenHash) {
    return {
      id: entry.id,
      displayName: entry.displayName,
      body: entry.body,
      date: entry.date,
      termKey: entry.termKey,
      createdAt: entry.createdAt,
      updatedAt: entry.updatedAt,
      mine: Boolean(tokenHash && sameHash(entry.tokenHash, tokenHash)),
    };
  }

  load();

  return {
    limits: { name: NAME_MAX, body: BODY_MAX },
    validToken: validToken,
    hashToken: hashToken,
    cleanName(raw) {
      return cleanText(raw, NAME_MAX);
    },
    cleanBody(raw) {
      return cleanText(raw, BODY_MAX);
    },
    list({ term, date, limit, tokenHash }) {
      let items = data.entries.slice();
      if (term) items = items.filter((entry) => entry.termKey === term);
      if (date) items = items.filter((entry) => entry.date === date);
      items.sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));
      const cap = Math.max(1, Math.min(100, limit || 50));
      return items.slice(0, cap).map((entry) => toPublic(entry, tokenHash));
    },
    create({ displayName, body, date, termKey, tokenHash }) {
      const now = new Date().toISOString();
      const entry = {
        id: crypto.randomBytes(8).toString('hex'),
        displayName: displayName,
        body: body,
        date: date,
        termKey: termKey,
        tokenHash: tokenHash,
        createdAt: now,
        updatedAt: now,
      };
      data.entries.push(entry);
      if (data.entries.length > MAX_ENTRIES) {
        data.entries = data.entries.slice(data.entries.length - MAX_ENTRIES);
      }
      persist();
      return toPublic(entry, tokenHash);
    },
    update(id, { body, displayName, tokenHash }) {
      const entry = data.entries.find((item) => item.id === id);
      if (!entry) return { error: '找不到这条手记。', status: 404 };
      if (!sameHash(entry.tokenHash, tokenHash)) return { error: '只能修改自己写下的手记。', status: 403 };
      entry.body = body;
      if (displayName) entry.displayName = displayName;
      entry.updatedAt = new Date().toISOString();
      persist();
      return { entry: toPublic(entry, tokenHash) };
    },
    remove(id, tokenHash) {
      const index = data.entries.findIndex((item) => item.id === id);
      if (index < 0) return { error: '找不到这条手记。', status: 404 };
      if (!sameHash(data.entries[index].tokenHash, tokenHash)) {
        return { error: '只能删除自己写下的手记。', status: 403 };
      }
      data.entries.splice(index, 1);
      persist();
      return { ok: true };
    },
  };
}

module.exports = { createJournalStore };
