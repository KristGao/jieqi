const path = require('path');
const express = require('express');
const Solar = require('../public/js/solar-terms');
const { createJournalStore } = require('./journal-store');

const PORT = Number(process.env.PORT || 4173);
const HOST = process.env.HOST || '0.0.0.0';
const publicDir = path.join(__dirname, '..', 'public');
const store = createJournalStore(path.join(__dirname, '..', 'data', 'journal.json'));
const buckets = new Map();

function clientIp(req) {
  return req.ip || req.socket.remoteAddress || 'unknown';
}

function allow(ip, bucket, max, windowMs) {
  const now = Date.now();
  const id = ip + ':' + bucket;
  let item = buckets.get(id);
  if (!item || now - item.start > windowMs) {
    item = { start: now, n: 0 };
    buckets.set(id, item);
  }
  item.n += 1;
  return item.n <= max;
}

function tokenOf(req) {
  const header = req.get('x-author-token') || '';
  return store.validToken(header) ? header : '';
}

function asyncRoute(fn) {
  return function route(req, res, next) {
    Promise.resolve(fn(req, res, next)).catch(next);
  };
}

const app = express();
app.disable('x-powered-by');
// 反代（Caddy、Render、Cloudflare Tunnel）后面按访客 IP 限流，而不是把所有人算成同一台代理。
app.set('trust proxy', 1);
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  res.setHeader(
    'Content-Security-Policy',
    "default-src 'self'; img-src 'self' data:; style-src 'self' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com data:; script-src 'self'; connect-src 'self'; base-uri 'self'; form-action 'self'"
  );
  next();
});
app.use(express.json({ limit: '16kb' }));

app.get('/api/health', (req, res) => {
  res.set('Cache-Control', 'no-store');
  res.json({ ok: true, timezone: 'Asia/Shanghai', journal: 'file' });
});

app.get('/api/journal', (req, res) => {
  res.set('Cache-Control', 'no-store');
  const term = typeof req.query.term === 'string' ? req.query.term : '';
  const date = typeof req.query.date === 'string' ? req.query.date : '';
  if (term && !Solar.termByKey(term)) {
    res.status(400).json({ error: '没有这个节气。' });
    return;
  }
  if (date && !Solar.isRealDate(date)) {
    res.status(400).json({ error: '日期无效。' });
    return;
  }
  const limit = Number(req.query.limit || 50);
  const token = tokenOf(req);
  const entries = store.list({
    term: term,
    date: date,
    limit: limit,
    tokenHash: token ? store.hashToken(token) : '',
  });
  res.json({ entries: entries });
});

app.post('/api/journal', asyncRoute(async (req, res) => {
  res.set('Cache-Control', 'no-store');
  if (!allow(clientIp(req), 'write', 20, 10 * 60 * 1000)) {
    res.status(429).json({ error: '写得太勤了，请稍后再试。' });
    return;
  }
  const token = tokenOf(req);
  if (!token) {
    res.status(400).json({ error: '缺少编辑令牌。请用本站页面写下，不要手写一个空请求。' });
    return;
  }
  const name = store.cleanName(req.body && req.body.displayName);
  if (name.error) {
    res.status(400).json({ error: '署名需要 1 到 ' + store.limits.name + ' 个字。' });
    return;
  }
  const body = store.cleanBody(req.body && req.body.body);
  if (body.error) {
    res.status(400).json({ error: body.error === '超过长度限制。' ? '手记请写在 ' + store.limits.body + ' 字以内。' : body.error });
    return;
  }
  const date = req.body && req.body.date;
  if (!Solar.isRealDate(date)) {
    res.status(400).json({ error: '请选择 1901 到 2099 年之间的真实日期。' });
    return;
  }
  const allowed = Solar.termsCoveringDate(date);
  const requested = req.body && req.body.termKey;
  const term = allowed.find((item) => item.key === requested) || allowed[allowed.length - 1];
  if (!term || (requested && !allowed.some((item) => item.key === requested))) {
    res.status(400).json({ error: '这一天并不落在所选节气里。' });
    return;
  }
  const entry = store.create({
    displayName: name.value,
    body: body.value,
    date: date,
    termKey: term.key,
    tokenHash: store.hashToken(token),
  });
  res.status(201).json({ entry: entry });
}));

app.patch('/api/journal/:id', asyncRoute(async (req, res) => {
  res.set('Cache-Control', 'no-store');
  if (!allow(clientIp(req), 'edit', 40, 10 * 60 * 1000)) {
    res.status(429).json({ error: '修改太频繁，请稍后再试。' });
    return;
  }
  const token = tokenOf(req);
  if (!token) {
    res.status(401).json({ error: '没有编辑令牌，不能修改。' });
    return;
  }
  const body = store.cleanBody(req.body && req.body.body);
  if (body.error) {
    res.status(400).json({ error: body.error === '超过长度限制。' ? '手记请写在 ' + store.limits.body + ' 字以内。' : body.error });
    return;
  }
  let displayName = '';
  if (req.body && req.body.displayName != null && String(req.body.displayName).trim()) {
    const name = store.cleanName(req.body.displayName);
    if (name.error) {
      res.status(400).json({ error: '署名需要 1 到 ' + store.limits.name + ' 个字。' });
      return;
    }
    displayName = name.value;
  }
  const result = store.update(req.params.id, {
    body: body.value,
    displayName: displayName,
    tokenHash: store.hashToken(token),
  });
  if (result.error) {
    res.status(result.status).json({ error: result.error });
    return;
  }
  res.json({ entry: result.entry });
}));

app.delete('/api/journal/:id', asyncRoute(async (req, res) => {
  res.set('Cache-Control', 'no-store');
  if (!allow(clientIp(req), 'edit', 40, 10 * 60 * 1000)) {
    res.status(429).json({ error: '操作太频繁，请稍后再试。' });
    return;
  }
  const token = tokenOf(req);
  if (!token) {
    res.status(401).json({ error: '没有编辑令牌，不能删除。' });
    return;
  }
  const result = store.remove(req.params.id, store.hashToken(token));
  if (result.error) {
    res.status(result.status).json({ error: result.error });
    return;
  }
  res.json({ ok: true });
}));

app.use(express.static(publicDir, { index: 'index.html', maxAge: 0, etag: true }));

app.use((err, req, res, next) => {
  if (err && (err.type === 'entity.parse.failed' || err.type === 'entity.too.large')) {
    res.status(400).json({ error: '请求无法读取。' });
    return;
  }
  res.status(500).json({ error: '服务器暂时没有完成这件事。' });
});

if (require.main === module) {
  app.listen(PORT, HOST, () => {
    console.log('二十四节气已在 http://' + (HOST === '0.0.0.0' ? 'localhost' : HOST) + ':' + PORT + ' 提供');
  });
}

module.exports = app;
