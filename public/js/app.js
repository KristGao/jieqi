import { createArmillary } from './scene3d.js';

const Solar = window.SolarTerms;
const COPY = window.TERM_COPY;
const IMAGES = window.TERM_IMAGES;
const LIVING = window.SEASON_LIVING;

const $ = (id) => document.getElementById(id);
const memory = {};

function storeGet(key) {
  try { return localStorage.getItem(key); } catch (err) { return memory[key] || null; }
}
function storeSet(key, value) {
  memory[key] = value;
  try { localStorage.setItem(key, value); } catch (err) { /* 隐私模式仍可继续浏览 */ }
}

function authorToken() {
  let token = storeGet('krist-journal-token');
  if (!token || !/^[a-f0-9]{32,64}$/i.test(token)) {
    const bytes = new Uint8Array(24);
    crypto.getRandomValues(bytes);
    token = Array.from(bytes).map((b) => b.toString(16).padStart(2, '0')).join('');
    storeSet('krist-journal-token', token);
  }
  return token;
}

const state = {
  followLive: true,
  selectedKey: 'daxue',
  selectedDate: '',
  calYear: 2026,
  calMonth: 12,
  tab: 'intro',
  journalFilter: 'term',
  editing: false,
  season: '',
};

let armillary = null;
let wheelChart = null;
let dayChart = null;
let daySeriesYear = 0;
let segmentCache = null;
let resizeTimer = 0;

function chars(value) {
  return Array.from(value || '').length;
}

function noonTerm(dateStr) {
  const parts = dateStr.split('-').map(Number);
  return Solar.activeTerm(Solar.utcFromShanghai(parts[0], parts[1], parts[2], 12, 0));
}

function segmentNow(now) {
  if (!segmentCache || now < segmentCache.start || now >= segmentCache.end) {
    segmentCache = Solar.segment(now);
  }
  return segmentCache;
}

function remainText(ms) {
  if (!Number.isFinite(ms) || ms < 0) return '';
  const total = Math.floor(ms / 60000);
  const days = Math.floor(total / 1440);
  const hours = Math.floor((total % 1440) / 60);
  const minutes = total % 60;
  if (days > 0) return '距下一气还有 ' + days + ' 天 ' + hours + ' 小时';
  return '距下一气还有 ' + hours + ' 小时 ' + minutes + ' 分';
}

function setSeason(season) {
  if (state.season === season) return;
  state.season = season;
  document.documentElement.dataset.season = season;
  document.documentElement.classList.add('is-shifting');
  window.setTimeout(() => document.documentElement.classList.remove('is-shifting'), 520);
  if (armillary) armillary.setSeason(season);
}

function paragraphs(text) {
  return String(text || '').split(/\n\n+/).map((part) => part.trim()).filter(Boolean);
}

function fillProse(node, text) {
  node.replaceChildren();
  paragraphs(text).forEach((part) => {
    const p = document.createElement('p');
    p.textContent = part;
    node.append(p);
  });
}

function termSpanEnd(item) {
  const list = Solar.TERMS;
  const idx = list.findIndex((term) => term.key === item.key);
  const next = list[(idx + 1) % list.length];
  const year = Solar.shanghaiParts(item.instant).year;
  return Solar.termsInYear(year).concat(Solar.termsInYear(year + 1))
    .find((term) => term.key === next.key && term.instant > item.instant);
}

function describeSelection(now) {
  const term = Solar.termByKey(state.selectedKey);
  const live = Solar.activeTerm(now);
  if (live.key === term.key) {
    const seg = segmentNow(now);
    return {
      term: term,
      longitudeText: live.longitude.toFixed(2) + '°（此刻）',
      when: '本次 ' + Solar.formatMinute(seg.start) + '，直至' + seg.next.name + ' ' + Solar.formatMinute(seg.end),
      progress: (now - seg.start) / (seg.end - seg.start),
      current: true,
      nextLine: seg.next.name + ' · ' + remainText(seg.end - now),
    };
  }
  const year = Solar.shanghaiParts(now).year;
  const pool = Solar.termsInYear(year - 1).concat(Solar.termsInYear(year), Solar.termsInYear(year + 1))
    .filter((item) => item.key === term.key)
    .sort((a, b) => a.instant - b.instant);
  const upcoming = pool.find((item) => item.instant > now) || pool[pool.length - 1];
  const recent = [...pool].reverse().find((item) => item.instant <= now);
  const shown = upcoming || recent;
  const end = shown ? termSpanEnd(shown) : null;
  return {
    term: term,
    longitudeText: term.lon + '°',
    when: (shown ? Solar.formatMinute(shown.instant) : '—') + (end ? '，直至' + end.name + ' ' + Solar.formatMinute(end.instant) : ''),
    progress: 0,
    current: false,
    nextLine: state.followLive ? '' : '正在翻阅，不是此刻的节气',
  };
}

function twoYearLine(key) {
  return [2026, 2027].map((year) => {
    const hit = Solar.termsInYear(year).find((item) => item.key === key);
    return hit ? year + ' ' + Solar.formatMinute(hit.instant).replace(year + '年', '') : '';
  }).join(' · ');
}

function renderCopy() {
  const copy = COPY[state.selectedKey];
  const term = Solar.termByKey(state.selectedKey);
  const season = LIVING[term.season];
  let text = copy.intro;
  if (state.tab === 'culture') text = copy.culture;
  if (state.tab === 'geo') text = copy.geography;
  if (state.tab === 'living') {
    text = [
      copy.living,
      '这一季在传统框架里属' + season.element + '，方位' + season.direction + '，类比到' + season.organ + '。' + season.rest,
      '这里的五行和方位是时令文化，不是占卜，不预测吉凶，也不代替医疗。',
    ].join('\n\n');
  }
  $('term-gloss').textContent = copy.gloss;
  fillProse($('term-body'), text);
  ['intro', 'culture', 'geo', 'living'].forEach((tab) => {
    $('tab-' + tab).setAttribute('aria-selected', tab === state.tab ? 'true' : 'false');
  });
}

function renderPhoto() {
  const image = IMAGES[COPY[state.selectedKey].image];
  const img = $('term-photo');
  if (img.dataset.src !== image.src) {
    img.classList.add('is-fading');
    img.dataset.src = image.src;
    img.src = image.src;
  }
  img.alt = image.alt;
  const caption = $('term-credit');
  caption.replaceChildren();
  caption.append(document.createTextNode(image.caption + ' '));
  const link = document.createElement('a');
  link.href = image.href;
  link.target = '_blank';
  link.rel = 'noreferrer';
  link.textContent = image.credit + ' · ' + image.license;
  caption.append(link);
}

function renderStage(now) {
  const info = describeSelection(now);
  const term = info.term;
  setSeason(term.season);
  $('stage-title').textContent = term.name;
  $('stage-lead').textContent = COPY[term.key].intro.split('。')[0] + '。';
  $('meta-kind').textContent = term.kind === '中' ? '中气' : '节';
  $('meta-lon').textContent = info.longitudeText;
  $('meta-when').textContent = info.when;
  $('meta-years').textContent = twoYearLine(term.key);
  $('now-seal').textContent = term.name;
  $('now-term').textContent = term.name;
  if (info.current) {
    $('now-next').textContent = info.nextLine;
    $('term-progress').style.width = Math.max(0, Math.min(1, info.progress)) * 100 + '%';
    $('progress-wrap').hidden = false;
  } else {
    $('now-next').textContent = '此刻是 ' + Solar.activeTerm(now).name + '。你正在看 ' + term.name;
    $('term-progress').style.width = '0%';
  }
  $('term-select').value = term.key;
  if (armillary) {
    armillary.highlight(term.key);
    armillary.setLongitude(Solar.sunLongitude(now));
  }
  renderPhoto();
  renderCopy();
  renderPostMeta();
}

function weekdayIndex(year, month, day) {
  const date = Solar.utcFromShanghai(year, month, day, 12, 0);
  const name = new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Shanghai', weekday: 'short' }).format(date);
  return { Mon: 0, Tue: 1, Wed: 2, Thu: 3, Fri: 4, Sat: 5, Sun: 6 }[name];
}

function daysInMonth(year, month) {
  for (let day = 31; day >= 28; day -= 1) {
    const parts = Solar.shanghaiParts(Solar.utcFromShanghai(year, month, day, 12, 0));
    if (parts.year === year && parts.month === month && parts.day === day) return day;
  }
  return 30;
}

function renderCalendar() {
  const year = state.calYear;
  const month = state.calMonth;
  $('month-label').textContent = year + ' 年 ' + month + ' 月';
  const marks = {};
  Solar.termsInYear(year).concat(Solar.termsInYear(year - 1), Solar.termsInYear(year + 1)).forEach((item) => {
    const key = Solar.dateKey(item.instant);
    marks[key] = item.name;
  });
  const grid = $('cal-grid');
  grid.replaceChildren();
  const first = weekdayIndex(year, month, 1);
  const count = daysInMonth(year, month);
  const prevMonth = month === 1 ? 12 : month - 1;
  const prevYear = month === 1 ? year - 1 : year;
  const prevCount = daysInMonth(prevYear, prevMonth);
  const today = Solar.dateKey(new Date());
  const cells = [];
  for (let i = 0; i < first; i += 1) {
    const day = prevCount - first + 1 + i;
    cells.push({ year: prevYear, month: prevMonth, day: day, out: true });
  }
  for (let day = 1; day <= count; day += 1) cells.push({ year: year, month: month, day: day, out: false });
  while (cells.length % 7 !== 0) {
    const nextIndex = cells.length - (first + count);
    const nextMonth = month === 12 ? 1 : month + 1;
    const nextYear = month === 12 ? year + 1 : year;
    cells.push({ year: nextYear, month: nextMonth, day: nextIndex + 1, out: true });
  }
  cells.forEach((cell) => {
    const key = cell.year + '-' + String(cell.month).padStart(2, '0') + '-' + String(cell.day).padStart(2, '0');
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'day' + (cell.out ? ' is-out' : '') + (key === today ? ' is-today' : '') + (key === state.selectedDate ? ' is-selected' : '');
    button.setAttribute('aria-pressed', key === state.selectedDate ? 'true' : 'false');
    const num = document.createElement('span');
    num.className = 'num';
    num.textContent = String(cell.day);
    const dot = document.createElement('i');
    dot.className = 'dot';
    const noon = noonTerm(key);
    dot.style.background = seasonColor(noon.season);
    button.append(num, dot);
    if (marks[key]) {
      const mark = document.createElement('span');
      mark.className = 'mark';
      mark.textContent = marks[key];
      button.append(mark);
    }
    button.setAttribute('aria-label', key + (marks[key] ? ' 交' + marks[key] : '') + ' 正午' + noon.name);
    button.addEventListener('click', () => openDate(key, true));
    grid.append(button);
  });

  const note = $('day-note');
  note.replaceChildren();
  if (Solar.isRealDate(state.selectedDate)) {
    const [y, m, d] = state.selectedDate.split('-').map(Number);
    const pool = Solar.termsInYear(y - 1).concat(Solar.termsInYear(y), Solar.termsInYear(y + 1));
    const hit = pool.find((item) => Solar.dateKey(item.instant) === state.selectedDate);
    const noon = noonTerm(state.selectedDate);
    const line = document.createElement('span');
    line.textContent = hit
      ? (Solar.formatMinute(hit.instant) + ' 交' + hit.name + '。正午是' + noon.name + '。')
      : ('正午是' + noon.name + '。这一天没有交节。');
    note.append(line);
    Solar.termsCoveringDate(state.selectedDate).forEach((term) => {
      const chip = document.createElement('button');
      chip.type = 'button';
      chip.className = 'textish';
      chip.textContent = '看' + term.name;
      chip.addEventListener('click', () => chooseTerm(term.key, true));
      note.append(chip);
    });
  }

  const list = $('year-list');
  list.replaceChildren();
  Solar.termsInYear(year).forEach((item) => {
    const button = document.createElement('button');
    button.type = 'button';
    const name = document.createElement('span');
    name.textContent = item.name + (item.kind === '中' ? ' · 中气' : ' · 节');
    const time = document.createElement('span');
    time.textContent = Solar.formatMinute(item.instant);
    button.append(name, time);
    button.addEventListener('click', () => openInstant(item));
    list.append(button);
  });
}

function seasonColor(season) {
  return { spring: '#e7b7c0', summer: '#e7d59a', autumn: '#e0a15a', winter: '#9fb4cc' }[season] || '#d4b483';
}

function renderPostMeta() {
  const term = postTerm();
  const browsing = Solar.termByKey(state.selectedKey);
  let text = '将记在 ' + state.selectedDate + ' · ' + (term ? term.name : '');
  if (term && browsing && term.key !== browsing.key) {
    text += '。这一天不在' + browsing.name + '，所以手记跟历上的节气走。';
  }
  $('post-meta').textContent = text;
}

function postTerm() {
  const covering = Solar.termsCoveringDate(state.selectedDate);
  return covering.find((term) => term.key === state.selectedKey) || covering[covering.length - 1] || null;
}

function render() {
  const now = new Date();
  renderStage(now);
  renderCalendar();
  updateCharts();
}

function chooseTerm(key, byUser) {
  if (!Solar.termByKey(key)) return;
  if (byUser) state.followLive = false;
  const changed = state.selectedKey !== key;
  state.selectedKey = key;
  if (changed) {
    $('now-seal').classList.remove('is-fresh');
    void $('now-seal').offsetWidth;
    $('now-seal').classList.add('is-fresh');
  }
  render();
  if (state.journalFilter === 'term') loadJournal();
}

function openDate(dateStr, byUser) {
  if (!Solar.isRealDate(dateStr)) return;
  if (byUser) state.followLive = false;
  state.selectedDate = dateStr;
  const parts = dateStr.split('-').map(Number);
  state.calYear = parts[0];
  state.calMonth = parts[1];
  state.selectedKey = noonTerm(dateStr).key;
  render();
  loadJournal();
}

function openInstant(item) {
  state.followLive = false;
  state.selectedDate = Solar.dateKey(item.instant);
  state.selectedKey = item.key;
  const parts = Solar.shanghaiParts(item.instant);
  state.calYear = parts.year;
  state.calMonth = parts.month;
  render();
  loadJournal();
}

function goToday() {
  const now = new Date();
  const clock = Solar.formatClock(now);
  state.followLive = true;
  state.selectedDate = clock.dateKey;
  state.selectedKey = Solar.activeTerm(now).key;
  state.calYear = clock.parts.year;
  state.calMonth = clock.parts.month;
  segmentCache = null;
  render();
  loadJournal();
}

function shiftMonth(delta) {
  let month = state.calMonth + delta;
  let year = state.calYear;
  if (month < 1) { month = 12; year -= 1; }
  if (month > 12) { month = 1; year += 1; }
  if (year < 1901 || year > 2099) return;
  state.calYear = year;
  state.calMonth = month;
  state.followLive = false;
  renderCalendar();
}

function stepTerm(delta) {
  const order = Solar.wheelOrder();
  const index = order.findIndex((term) => term.key === state.selectedKey);
  const next = order[(index + delta + order.length) % order.length];
  chooseTerm(next.key, true);
}

function chartInk() {
  const style = getComputedStyle(document.documentElement);
  return {
    ink: style.getPropertyValue('--ink').trim() || '#f4efe6',
    muted: style.getPropertyValue('--muted').trim() || '#c3bdb2',
    accent: style.getPropertyValue('--accent').trim() || '#d4b483',
    line: 'rgba(244,239,230,0.18)',
  };
}

function wheelData() {
  const colors = {
    spring: ['#6eae86', '#d7a3ad', '#8fbf9a', '#efc6c4', '#9ec9a4', '#c98b96'],
    summer: ['#1f8a84', '#d45d4a', '#e0b15a', '#3e9a8c', '#c4483c', '#f0d08a'],
    autumn: ['#d0894a', '#a6532c', '#e0b07a', '#8d4a32', '#c4783a', '#6e3b2c'],
    winter: ['#8ea4be', '#d4b483', '#6e84a0', '#efe6d4', '#9aaec4', '#c4a574'],
  };
  const count = { spring: 0, summer: 0, autumn: 0, winter: 0 };
  const wide = window.innerWidth > 760;
  return Solar.wheelOrder().map((term) => {
    const palette = colors[term.season];
    const color = palette[count[term.season] % palette.length];
    count[term.season] += 1;
    const selected = term.key === state.selectedKey;
    return {
      name: term.name,
      value: selected ? 1.16 : 1,
      key: term.key,
      selected: selected,
      label: { show: wide || selected, color: chartInk().ink, fontSize: wide ? 12 : 11 },
      itemStyle: {
        color: color,
        borderRadius: 6,
        borderColor: selected ? '#f4efe6' : 'transparent',
        borderWidth: selected ? 2 : 0,
      },
    };
  });
}

function buildDaySeries(year) {
  const keys = [];
  const hours = [];
  const start = Solar.utcFromShanghai(year, 1, 1, 12, 0);
  for (let i = 0; i < 370; i += 1) {
    const date = new Date(start.getTime() + i * 86400000);
    const key = Solar.dateKey(date);
    if (!key.startsWith(String(year))) {
      if (i > 10) break;
      continue;
    }
    keys.push(key);
    hours.push(Number(Solar.dayLengthHours(39.9042, Solar.sunLongitude(date)).toFixed(2)));
  }
  return { keys: keys, hours: hours };
}

function updateCharts() {
  if (!wheelChart || !dayChart || typeof window.echarts === 'undefined') return;
  const ink = chartInk();
  const term = Solar.termByKey(state.selectedKey);
  wheelChart.setOption({
    backgroundColor: 'transparent',
    tooltip: {
      trigger: 'item',
      backgroundColor: 'rgba(12,16,22,0.92)',
      borderColor: ink.line,
      textStyle: { color: ink.ink },
      formatter: (params) => {
        const item = Solar.termByKey(params.data.key);
        return item.name + '<br>视黄经 ' + item.lon + '°<br>' + (item.kind === '中' ? '中气' : '节');
      },
    },
    title: {
      text: term.name,
      subtext: '黄经 ' + term.lon + '°',
      left: 'center',
      top: 'center',
      textStyle: { color: ink.ink, fontSize: window.innerWidth < 400 ? 22 : 30, fontWeight: 400, fontFamily: 'ZCOOL XiaoWei, Songti SC, serif' },
      subtextStyle: { color: ink.muted, fontSize: 12 },
    },
    series: [{
      type: 'pie',
      radius: ['46%', '74%'],
      startAngle: 90,
      clockwise: true,
      padAngle: 1.1,
      selectedMode: 'single',
      selectedOffset: 8,
      animationDurationUpdate: 500,
      data: wheelData(),
    }],
  });

  const year = state.calYear;
  if (daySeriesYear !== year) {
    daySeriesYear = year;
    const series = buildDaySeries(year);
    dayChart.setOption({
      backgroundColor: 'transparent',
      grid: { left: 46, right: 16, top: 28, bottom: 32 },
      tooltip: {
        trigger: 'axis',
        backgroundColor: 'rgba(12,16,22,0.92)',
        borderColor: ink.line,
        textStyle: { color: ink.ink },
        formatter: (items) => {
          const item = items[0];
          return item.axisValue + '<br>理论昼长 ' + item.data + ' 小时';
        },
      },
      xAxis: {
        type: 'category',
        data: series.keys,
        axisLabel: {
          color: ink.muted,
          interval: (index, value) => String(value).slice(8) === '01',
          formatter: (value) => Number(String(value).slice(5, 7)) + '月',
        },
        axisTick: { show: false },
        axisLine: { lineStyle: { color: ink.line } },
      },
      yAxis: {
        type: 'value',
        min: 8,
        max: 16,
        axisLabel: { color: ink.muted, formatter: '{value} h' },
        splitLine: { lineStyle: { color: ink.line } },
      },
      series: [{
        type: 'line',
        smooth: true,
        showSymbol: false,
        data: series.hours,
        lineStyle: { width: 2.4, color: ink.accent },
        areaStyle: { color: ink.accent, opacity: 0.12 },
      }],
    }, true);
  } else {
    dayChart.setOption({
      series: [{ lineStyle: { color: ink.accent }, areaStyle: { color: ink.accent, opacity: 0.12 } }],
    });
  }
  const today = state.selectedDate;
  const option = dayChart.getOption();
  const categories = option.xAxis && option.xAxis[0] ? option.xAxis[0].data : [];
  if (categories && categories.indexOf(today) >= 0) {
    dayChart.setOption({
      series: [{
        markLine: {
          symbol: 'none',
          label: { formatter: '所选日', color: ink.muted },
          lineStyle: { color: ink.accent, type: 'dashed' },
          data: [{ xAxis: today }],
        },
      }],
    });
  }
}

function initCharts() {
  if (typeof window.echarts === 'undefined') {
    $('chart-wheel').textContent = '节气轮没有载入。请确认 /vendor/echarts.min.js 能打开。';
    return;
  }
  wheelChart = window.echarts.init($('chart-wheel'), null, { renderer: 'canvas' });
  dayChart = window.echarts.init($('chart-day'), null, { renderer: 'canvas' });
  wheelChart.on('click', (params) => {
    if (params.data && params.data.key) chooseTerm(params.data.key, true);
  });
  updateCharts();
}

function initScene() {
  const canvas = $('armillary');
  try {
    armillary = createArmillary(canvas, {
      terms: Solar.TERMS,
      onSelect: (key) => chooseTerm(key, true),
      onHover: (hit) => {
        const tip = $('armillary-tip');
        if (!hit) {
          tip.hidden = true;
          return;
        }
        tip.hidden = false;
        tip.textContent = hit.name;
        tip.style.left = Math.min(hit.x + 12, canvas.clientWidth - 72) + 'px';
        tip.style.top = Math.max(8, hit.y - 28) + 'px';
      },
    });
    armillary.setSeason(state.season || 'winter');
    armillary.highlight(state.selectedKey);
    armillary.setLongitude(Solar.sunLongitude(new Date()));
  } catch (err) {
    $('scene-fallback').hidden = false;
  }
}

function journalQuery() {
  const params = new URLSearchParams();
  if (state.journalFilter === 'term') params.set('term', state.selectedKey);
  if (state.journalFilter === 'date') params.set('date', state.selectedDate);
  params.set('limit', '50');
  return params.toString();
}

function formatEntryTime(iso) {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return Solar.formatMinute(date);
}

function renderJournal(entries) {
  const list = $('journal-list');
  list.replaceChildren();
  if (!entries.length) {
    const empty = document.createElement('p');
    empty.className = 'empty';
    const term = Solar.termByKey(state.selectedKey);
    empty.textContent = state.journalFilter === 'all'
      ? '还没有手记。写下第一则，同一部署上的其他人刷新就能看见。'
      : '这一' + (state.journalFilter === 'date' ? '天' : '气') + '还没有手记。' + (term ? term.name : '') + '欢迎第一句。';
    list.append(empty);
    return;
  }
  entries.forEach((entry) => {
    const card = document.createElement('article');
    card.className = 'entry';
    const head = document.createElement('header');
    const who = document.createElement('div');
    who.className = 'who';
    who.textContent = entry.displayName;
    const badge = document.createElement('span');
    badge.className = 'badge';
    const term = Solar.termByKey(entry.termKey);
    badge.textContent = (term ? term.name : entry.termKey) + ' · ' + entry.date;
    who.append(badge);
    if (entry.mine) {
      const mine = document.createElement('span');
      mine.className = 'badge';
      mine.textContent = '我的';
      who.append(mine);
    }
    const when = document.createElement('div');
    when.className = 'when';
    when.textContent = formatEntryTime(entry.createdAt) + (entry.updatedAt && entry.updatedAt !== entry.createdAt ? ' · 已修改' : '');
    head.append(who, when);
    const body = document.createElement('p');
    body.textContent = entry.body;
    card.append(head, body);
    if (entry.mine) {
      const actions = document.createElement('div');
      actions.className = 'entry-actions';
      const edit = document.createElement('button');
      edit.type = 'button';
      edit.className = 'ghost';
      edit.textContent = '修改';
      const del = document.createElement('button');
      del.type = 'button';
      del.className = 'ghost';
      del.textContent = '删除';
      edit.addEventListener('click', () => beginEdit(entry, card, body, actions));
      del.addEventListener('click', () => removeEntry(entry.id));
      actions.append(edit, del);
      card.append(actions);
    }
    list.append(card);
  });
}

function beginEdit(entry, card, body, actions) {
  state.editing = true;
  const area = document.createElement('textarea');
  area.maxLength = 400;
  area.value = entry.body;
  const save = document.createElement('button');
  save.type = 'button';
  save.className = 'solid';
  save.textContent = '保存';
  const cancel = document.createElement('button');
  cancel.type = 'button';
  cancel.className = 'ghost';
  cancel.textContent = '取消';
  actions.replaceChildren(save, cancel);
  body.replaceWith(area);
  cancel.addEventListener('click', () => {
    state.editing = false;
    loadJournal();
  });
  save.addEventListener('click', async () => {
    save.disabled = true;
    const res = await fetch('/api/journal/' + entry.id, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', 'X-Author-Token': authorToken() },
      body: JSON.stringify({ body: area.value, displayName: $('author-name').value }),
    });
    const data = await res.json().catch(() => ({}));
    state.editing = false;
    if (!res.ok) {
      $('journal-status').textContent = data.error || '没有改成。';
      loadJournal();
      return;
    }
    $('journal-status').textContent = '已保存。别人刷新后会看到新的句子。';
    loadJournal();
  });
}

async function removeEntry(id) {
  if (!window.confirm('确定删掉这则手记？同一部署上的其他人也将看不见。')) return;
  const res = await fetch('/api/journal/' + id, {
    method: 'DELETE',
    headers: { 'X-Author-Token': authorToken() },
  });
  const data = await res.json().catch(() => ({}));
  $('journal-status').textContent = res.ok ? '已删除。' : (data.error || '没有删成。');
  loadJournal();
}

async function loadJournal() {
  if (state.editing) return;
  try {
    const res = await fetch('/api/journal?' + journalQuery(), {
      cache: 'no-store',
      headers: { 'X-Author-Token': authorToken() },
    });
    if (!res.ok) throw new Error('bad');
    const data = await res.json();
    renderJournal(data.entries || []);
  } catch (err) {
    $('journal-status').textContent = '手记服务没有连上。别人的字只有在运行本仓库的服务器时才能互相看见。';
  }
}

function setFilter(filter) {
  state.journalFilter = filter;
  ['term', 'date', 'all'].forEach((key) => {
    $('filter-' + key).setAttribute('aria-pressed', key === filter ? 'true' : 'false');
  });
  loadJournal();
}

function bind() {
  $('btn-today').addEventListener('click', goToday);
  $('btn-journal').addEventListener('click', () => $('journal').scrollIntoView({ behavior: 'smooth', block: 'start' }));
  $('btn-prev').addEventListener('click', () => stepTerm(-1));
  $('btn-next').addEventListener('click', () => stepTerm(1));
  $('btn-reset').addEventListener('click', () => { if (armillary) armillary.resetView(); });
  $('month-prev').addEventListener('click', () => shiftMonth(-1));
  $('month-next').addEventListener('click', () => shiftMonth(1));
  $('term-select').addEventListener('change', () => chooseTerm($('term-select').value, true));
  ['intro', 'culture', 'geo', 'living'].forEach((tab) => {
    $('tab-' + tab).addEventListener('click', () => {
      state.tab = tab;
      renderCopy();
    });
  });
  $('filter-term').addEventListener('click', () => setFilter('term'));
  $('filter-date').addEventListener('click', () => setFilter('date'));
  $('filter-all').addEventListener('click', () => setFilter('all'));
  $('journal-refresh').addEventListener('click', () => {
    state.editing = false;
    loadJournal();
  });
  $('author-name').value = storeGet('krist-journal-name') || '';
  $('author-name').addEventListener('change', () => storeSet('krist-journal-name', $('author-name').value.trim()));
  $('post-body').addEventListener('input', () => {
    $('post-count').textContent = chars($('post-body').value) + ' / 400';
  });
  $('term-photo').addEventListener('load', () => $('term-photo').classList.remove('is-fading'));
  $('journal-form').addEventListener('submit', async (event) => {
    event.preventDefault();
    const term = postTerm();
    const name = $('author-name').value.trim();
    const body = $('post-body').value.trim();
    if (!name || !body || !term) {
      $('journal-status').textContent = '署名、正文和日期都要有。';
      return;
    }
    $('post-btn').disabled = true;
    try {
      const res = await fetch('/api/journal', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Author-Token': authorToken() },
        body: JSON.stringify({
          displayName: name,
          body: body,
          date: state.selectedDate,
          termKey: term.key,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        $('journal-status').textContent = data.error || '没有写上。';
        return;
      }
      storeSet('krist-journal-name', name);
      $('post-body').value = '';
      $('post-count').textContent = '0 / 400';
      $('journal-status').textContent = '已写下。同一部署里的其他人刷新或稍等片刻就能看见。';
      if (state.journalFilter === 'term' && term.key !== state.selectedKey) setFilter('date');
      else loadJournal();
    } catch (err) {
      $('journal-status').textContent = '手记服务没有连上。请先在这台机器运行服务器。';
    } finally {
      $('post-btn').disabled = false;
    }
  });

  const onResize = () => {
    window.clearTimeout(resizeTimer);
    resizeTimer = window.setTimeout(() => {
      if (wheelChart) wheelChart.resize();
      if (dayChart) dayChart.resize();
      if (armillary) armillary.resize();
      updateCharts();
    }, 120);
  };
  window.addEventListener('resize', onResize);
  if (window.ResizeObserver) {
    const observer = new ResizeObserver(onResize);
    observer.observe($('chart-wheel'));
    observer.observe($('chart-day'));
    observer.observe(canvasParent());
  }
}

function canvasParent() {
  return $('armillary').parentElement;
}

function tick() {
  const now = new Date();
  const clock = Solar.formatClock(now);
  $('now-clock').textContent = clock.text + ' · 北京时间';
  if (armillary) armillary.setLongitude(Solar.sunLongitude(now));
  if (!state.followLive) return;
  const key = Solar.activeTerm(now).key;
  if (key !== state.selectedKey || clock.dateKey !== state.selectedDate) {
    state.selectedKey = key;
    state.selectedDate = clock.dateKey;
    state.calYear = clock.parts.year;
    state.calMonth = clock.parts.month;
    segmentCache = null;
    render();
    if (state.journalFilter !== 'all') loadJournal();
    return;
  }
  const seg = segmentNow(now);
  $('now-next').textContent = seg.next.name + ' · ' + remainText(seg.end - now);
  $('term-progress').style.width = Math.max(0, Math.min(1, (now - seg.start) / (seg.end - seg.start))) * 100 + '%';
  $('meta-lon').textContent = Solar.sunLongitude(now).toFixed(2) + '°（此刻）';
}

function fillTermSelect() {
  const select = $('term-select');
  Solar.wheelOrder().forEach((term) => {
    const option = document.createElement('option');
    option.value = term.key;
    option.textContent = term.name;
    select.append(option);
  });
}

fillTermSelect();
$('token-hint').textContent = '此浏览器记号 ' + authorToken().slice(-4);
bind();
initScene();
initCharts();
goToday();
tick();
window.setInterval(tick, 1000);
window.setInterval(() => {
  if (!document.hidden) loadJournal();
}, 12000);
window.requestAnimationFrame(() => {
  if (wheelChart) wheelChart.resize();
  if (dayChart) dayChart.resize();
  if (armillary) armillary.resize();
});
