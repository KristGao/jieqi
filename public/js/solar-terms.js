/**
 * 二十四节气：按太阳视黄经计算，而不是写死某一年的日期。
 *
 * 定义与 GB/T 33661-2017《农历的编算和颁行》一致：以地球中心所见、
 * 太阳视圆面中心的视黄经为准，每 15° 一个节气。黄经由 astronomy-engine
 *（Don Cross，MIT）计算。钟面换算为固定东八区（Asia/Shanghai，UTC+8），
 * 不回溯 1991 年以前中国实行过的夏令时。
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports && typeof window === 'undefined') {
    module.exports = factory(require('astronomy-engine'));
  } else {
    root.SolarTerms = factory(root.Astronomy);
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function (Astronomy) {
  if (!Astronomy || typeof Astronomy.SunPosition !== 'function') {
    throw new Error('缺少 astronomy-engine');
  }

  const TERMS = [
    { key: 'xiaohan', name: '小寒', lon: 285, season: 'winter', kind: '节' },
    { key: 'dahan', name: '大寒', lon: 300, season: 'winter', kind: '中' },
    { key: 'lichun', name: '立春', lon: 315, season: 'spring', kind: '节' },
    { key: 'yushui', name: '雨水', lon: 330, season: 'spring', kind: '中' },
    { key: 'jingzhe', name: '惊蛰', lon: 345, season: 'spring', kind: '节' },
    { key: 'chunfen', name: '春分', lon: 0, season: 'spring', kind: '中' },
    { key: 'qingming', name: '清明', lon: 15, season: 'spring', kind: '节' },
    { key: 'guyu', name: '谷雨', lon: 30, season: 'spring', kind: '中' },
    { key: 'lixia', name: '立夏', lon: 45, season: 'summer', kind: '节' },
    { key: 'xiaoman', name: '小满', lon: 60, season: 'summer', kind: '中' },
    { key: 'mangzhong', name: '芒种', lon: 75, season: 'summer', kind: '节' },
    { key: 'xiazhi', name: '夏至', lon: 90, season: 'summer', kind: '中' },
    { key: 'xiaoshu', name: '小暑', lon: 105, season: 'summer', kind: '节' },
    { key: 'dashu', name: '大暑', lon: 120, season: 'summer', kind: '中' },
    { key: 'liqiu', name: '立秋', lon: 135, season: 'autumn', kind: '节' },
    { key: 'chushu', name: '处暑', lon: 150, season: 'autumn', kind: '中' },
    { key: 'bailu', name: '白露', lon: 165, season: 'autumn', kind: '节' },
    { key: 'qiufen', name: '秋分', lon: 180, season: 'autumn', kind: '中' },
    { key: 'hanlu', name: '寒露', lon: 195, season: 'autumn', kind: '节' },
    { key: 'shuangjiang', name: '霜降', lon: 210, season: 'autumn', kind: '中' },
    { key: 'lidong', name: '立冬', lon: 225, season: 'winter', kind: '节' },
    { key: 'xiaoxue', name: '小雪', lon: 240, season: 'winter', kind: '中' },
    { key: 'daxue', name: '大雪', lon: 255, season: 'winter', kind: '节' },
    { key: 'dongzhi', name: '冬至', lon: 270, season: 'winter', kind: '中' },
  ];

  const BY_KEY = new Map(TERMS.map((term) => [term.key, term]));
  const YEAR_CACHE = new Map();
  const OBLIQUITY = 23.4392911 * Math.PI / 180;

  function cloneTerm(term, extra) {
    return {
      key: term.key,
      name: term.name,
      lon: term.lon,
      season: term.season,
      kind: term.kind,
      ...(extra || {}),
    };
  }

  function pad(n) {
    return String(n).padStart(2, '0');
  }

  function utcFromShanghai(year, month, day, hour, minute, second) {
    return new Date(Date.UTC(year, month - 1, day, hour - 8, minute || 0, second || 0));
  }

  function shanghaiParts(date) {
    const fmt = new Intl.DateTimeFormat('en-US', {
      timeZone: 'Asia/Shanghai',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hourCycle: 'h23',
    });
    const bag = {};
    fmt.formatToParts(date).forEach((part) => {
      if (part.type !== 'literal') bag[part.type] = part.value;
    });
    if (bag.hour === '24') bag.hour = '00';
    return {
      year: Number(bag.year),
      month: Number(bag.month),
      day: Number(bag.day),
      hour: Number(bag.hour),
      minute: Number(bag.minute),
      second: Number(bag.second),
    };
  }

  function dateKey(date) {
    const p = shanghaiParts(date);
    return p.year + '-' + pad(p.month) + '-' + pad(p.day);
  }

  function formatMinute(date) {
    const rounded = new Date(Math.round(date.getTime() / 60000) * 60000);
    const p = shanghaiParts(rounded);
    return p.year + '年' + p.month + '月' + p.day + '日 ' + pad(p.hour) + ':' + pad(p.minute);
  }

  function formatClock(date) {
    const p = shanghaiParts(date);
    const weekday = new Intl.DateTimeFormat('zh-CN', {
      timeZone: 'Asia/Shanghai',
      weekday: 'short',
    }).format(date);
    return {
      text: p.year + '年' + p.month + '月' + p.day + '日 ' + weekday + ' ' + pad(p.hour) + ':' + pad(p.minute) + ':' + pad(p.second),
      dateKey: p.year + '-' + pad(p.month) + '-' + pad(p.day),
      parts: p,
    };
  }

  function sunLongitude(date) {
    let lon = Astronomy.SunPosition(date).elon % 360;
    if (lon < 0) lon += 360;
    return lon;
  }

  function termFromLongitude(lon) {
    let best = null;
    for (let i = 0; i < TERMS.length; i += 1) {
      const term = TERMS[i];
      if (term.lon <= lon + 1e-8 && (best === null || term.lon >= best.lon)) best = term;
    }
    return best || TERMS[5];
  }

  function activeTerm(date) {
    const longitude = sunLongitude(date);
    return cloneTerm(termFromLongitude(longitude), { longitude: longitude, at: date });
  }

  function termByKey(key) {
    const term = BY_KEY.get(key);
    return term ? cloneTerm(term) : null;
  }

  function findSunLongitude(targetLon, startDate, maxDays) {
    const endMs = startDate.getTime() + maxDays * 86400000;
    let cursor = startDate.getTime();
    while (cursor < endMs - 500) {
      const remainDays = (endMs - cursor) / 86400000;
      const windowDays = Math.min(18, remainDays);
      if (windowDays < 0.08) break;
      let hit = null;
      try {
        hit = Astronomy.SearchSunLongitude(targetLon, new Date(cursor), windowDays);
      } catch (err) {
        hit = null;
      }
      if (hit && hit.date) return hit.date;
      const stepDays = Math.max(0.5, windowDays - 1.25);
      cursor += stepDays * 86400000;
    }
    return null;
  }

  function roughInstant(lon, year) {
    const anchor = Date.UTC(2026, 2, 20, 14, 46, 0);
    const equinox = anchor + (year - 2026) * 365.242189 * 86400000;
    let ms = equinox + (lon / 360) * 365.242189 * 86400000;
    const roughYear = shanghaiParts(new Date(ms)).year;
    if (roughYear > year) ms -= 365.242189 * 86400000;
    if (roughYear < year) ms += 365.242189 * 86400000;
    return new Date(ms);
  }

  function instantInYear(term, year) {
    const guess = roughInstant(term.lon, year);
    let instant = findSunLongitude(term.lon, new Date(guess.getTime() - 8 * 86400000), 18);
    if (!instant || shanghaiParts(instant).year !== year) {
      instant = findSunLongitude(term.lon, utcFromShanghai(year, 1, 1, 0, 0), 380);
    }
    if (!instant || shanghaiParts(instant).year !== year) return null;
    return cloneTerm(term, { instant: instant });
  }

  function termsInYear(year) {
    if (YEAR_CACHE.has(year)) return YEAR_CACHE.get(year);
    const list = [];
    TERMS.forEach((term) => {
      const hit = instantInYear(term, year);
      if (hit) list.push(hit);
    });
    list.sort((a, b) => a.instant - b.instant);
    YEAR_CACHE.set(year, list);
    return list;
  }

  function segment(date) {
    const term = activeTerm(date);
    const start = findSunLongitude(term.lon, new Date(date.getTime() - 20 * 86400000), 22);
    const nextMeta = TERMS[(TERMS.findIndex((item) => item.key === term.key) + 1) % TERMS.length];
    let end = findSunLongitude(nextMeta.lon, new Date(date.getTime() - 60000), 22);
    if (end && end.getTime() <= date.getTime()) {
      end = findSunLongitude(nextMeta.lon, new Date(date.getTime() + 1000), 22);
    }
    return {
      term: term,
      start: start,
      end: end,
      next: cloneTerm(nextMeta),
    };
  }

  function termsCoveringDate(dateStr) {
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr);
    if (!match) return [];
    const year = Number(match[1]);
    const month = Number(match[2]);
    const day = Number(match[3]);
    const morning = activeTerm(utcFromShanghai(year, month, day, 0, 0, 20));
    const night = activeTerm(utcFromShanghai(year, month, day, 23, 59, 50));
    const keys = [];
    [morning, night].forEach((term) => {
      if (!keys.some((item) => item.key === term.key)) keys.push(cloneTerm(term));
    });
    return keys;
  }

  function isRealDate(dateStr) {
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr);
    if (!match) return false;
    const year = Number(match[1]);
    const month = Number(match[2]);
    const day = Number(match[3]);
    if (year < 1901 || year > 2099 || month < 1 || month > 12 || day < 1 || day > 31) return false;
    const parts = shanghaiParts(utcFromShanghai(year, month, day, 12, 0));
    return parts.year === year && parts.month === month && parts.day === day;
  }

  function dayLengthHours(latitudeDeg, sunLonDeg) {
    const phi = latitudeDeg * Math.PI / 180;
    const delta = Math.asin(Math.sin(OBLIQUITY) * Math.sin(sunLonDeg * Math.PI / 180));
    const cosH = -Math.tan(phi) * Math.tan(delta);
    if (cosH <= -1) return 24;
    if (cosH >= 1) return 0;
    return (2 * Math.acos(cosH) * 180 / Math.PI) / 15;
  }

  function wheelOrder() {
    const start = TERMS.findIndex((term) => term.key === 'lichun');
    return TERMS.slice(start).concat(TERMS.slice(0, start)).map((term) => cloneTerm(term));
  }

  return {
    TERMS: TERMS.map((term) => cloneTerm(term)),
    sunLongitude: sunLongitude,
    activeTerm: activeTerm,
    termByKey: termByKey,
    segment: segment,
    termsInYear: termsInYear,
    termsCoveringDate: termsCoveringDate,
    utcFromShanghai: utcFromShanghai,
    shanghaiParts: shanghaiParts,
    dateKey: dateKey,
    formatMinute: formatMinute,
    formatClock: formatClock,
    dayLengthHours: dayLengthHours,
    isRealDate: isRealDate,
    wheelOrder: wheelOrder,
  };
});
