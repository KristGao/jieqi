const fs = require('fs');
const os = require('os');
const path = require('path');
const assert = require('assert');
const { createJournalStore } = require('../server/journal-store');

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'krist-journal-'));
const store = createJournalStore(path.join(dir, 'journal.json'));
const tokenA = 'a'.repeat(48);
const tokenB = 'b'.repeat(48);
const hashA = store.hashToken(tokenA);
const hashB = store.hashToken(tokenB);

const name = store.cleanName('  林间 ');
const body = store.cleanBody('大雪这天，窗上有一层薄霜。');
assert.strictEqual(name.value, '林间');
assert.ok(!store.cleanBody('   ').value);
assert.ok(store.cleanBody('x'.repeat(401)).error);
assert.ok(store.cleanBody('<script>alert(1)</script>你好').value.indexOf('<') === -1);

const entry = store.create({
  displayName: name.value,
  body: body.value,
  date: '2026-12-07',
  termKey: 'daxue',
  tokenHash: hashA,
});
assert.strictEqual(entry.mine, true);

const seenByB = store.list({ tokenHash: hashB }).find((item) => item.id === entry.id);
assert.strictEqual(seenByB.mine, false);
assert.strictEqual(seenByB.body, entry.body);

const blocked = store.update(entry.id, { body: '改别人的', tokenHash: hashB });
assert.strictEqual(blocked.status, 403);
const removed = store.remove(entry.id, hashB);
assert.strictEqual(removed.status, 403);

const edited = store.update(entry.id, { body: '改成自己的句子。', tokenHash: hashA });
assert.strictEqual(edited.entry.body, '改成自己的句子。');
assert.ok(edited.entry.updatedAt >= edited.entry.createdAt);

const gone = store.remove(entry.id, hashA);
assert.strictEqual(gone.ok, true);
assert.strictEqual(store.list({}).length, 0);

console.log('手记权限核对通过。');
