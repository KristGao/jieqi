const assert = require('assert');
const Solar = require('../public/js/solar-terms');

// 对照香港天文台 2026/2027 节气资料、紫金山天文台 2026 年日历（GB/T 33661-2017）。
// 中气时刻见天文台 PDF；其余节气与同一套公报的分钟表一致。允许与公报相差 70 秒。
const expected = [
  [2026, 1, 5, 16, 23, '小寒'],
  [2026, 1, 20, 9, 45, '大寒'],
  [2026, 2, 4, 4, 2, '立春'],
  [2026, 2, 18, 23, 52, '雨水'],
  [2026, 3, 5, 21, 59, '惊蛰'],
  [2026, 3, 20, 22, 46, '春分'],
  [2026, 4, 5, 2, 40, '清明'],
  [2026, 4, 20, 9, 39, '谷雨'],
  [2026, 5, 5, 19, 49, '立夏'],
  [2026, 5, 21, 8, 37, '小满'],
  [2026, 6, 5, 23, 48, '芒种'],
  [2026, 6, 21, 16, 25, '夏至'],
  [2026, 7, 7, 9, 57, '小暑'],
  [2026, 7, 23, 3, 13, '大暑'],
  [2026, 8, 7, 19, 43, '立秋'],
  [2026, 8, 23, 10, 19, '处暑'],
  [2026, 9, 7, 22, 41, '白露'],
  [2026, 9, 23, 8, 5, '秋分'],
  [2026, 10, 8, 14, 29, '寒露'],
  [2026, 10, 23, 17, 38, '霜降'],
  [2026, 11, 7, 17, 52, '立冬'],
  [2026, 11, 22, 15, 23, '小雪'],
  [2026, 12, 7, 10, 53, '大雪'],
  [2026, 12, 22, 4, 50, '冬至'],
  [2027, 1, 5, 22, 10, '小寒'],
  [2027, 1, 20, 15, 30, '大寒'],
  [2027, 2, 4, 9, 46, '立春'],
  [2027, 2, 19, 5, 33, '雨水'],
  [2027, 3, 6, 3, 40, '惊蛰'],
  [2027, 3, 21, 4, 25, '春分'],
  [2027, 4, 5, 8, 18, '清明'],
  [2027, 4, 20, 15, 18, '谷雨'],
  [2027, 5, 6, 1, 25, '立夏'],
  [2027, 5, 21, 14, 18, '小满'],
  [2027, 6, 6, 5, 26, '芒种'],
  [2027, 6, 21, 22, 11, '夏至'],
  [2027, 7, 7, 15, 37, '小暑'],
  [2027, 7, 23, 9, 5, '大暑'],
  [2027, 8, 8, 1, 27, '立秋'],
  [2027, 8, 23, 16, 14, '处暑'],
  [2027, 9, 8, 4, 28, '白露'],
  [2027, 9, 23, 14, 2, '秋分'],
  [2027, 10, 8, 20, 17, '寒露'],
  [2027, 10, 23, 23, 33, '霜降'],
  [2027, 11, 7, 23, 39, '立冬'],
  [2027, 11, 22, 21, 16, '小雪'],
  [2027, 12, 7, 16, 38, '大雪'],
  [2027, 12, 22, 10, 42, '冬至'],
];

let worst = 0;
for (const year of [2026, 2027]) {
  const list = Solar.termsInYear(year);
  assert.strictEqual(list.length, 24, year + ' 应有 24 个节气');
  for (let i = 1; i < list.length; i += 1) {
    const gap = (list[i].instant - list[i - 1].instant) / 86400000;
    assert.ok(gap > 13.5 && gap < 16.5, list[i].name + ' 间隔异常 ' + gap);
  }
  const rows = expected.filter((row) => row[0] === year);
  for (const row of rows) {
    const hit = list.find((item) => item.name === row[5]);
    const exp = Solar.utcFromShanghai(row[0], row[1], row[2], row[3], row[4]);
    const diff = Math.abs(hit.instant - exp) / 1000;
    worst = Math.max(worst, diff);
    assert.ok(diff <= 70, row[5] + ' ' + year + ' 相差 ' + diff.toFixed(1) + ' 秒');
  }
}

const before = Solar.utcFromShanghai(2026, 12, 7, 10, 30);
const after = Solar.utcFromShanghai(2026, 12, 7, 11, 10);
assert.strictEqual(Solar.activeTerm(before).key, 'xiaoxue');
assert.strictEqual(Solar.activeTerm(after).key, 'daxue');

const sample = new Date('2026-12-07T07:41:00Z');
assert.strictEqual(Solar.activeTerm(sample).key, 'daxue');
assert.strictEqual(Solar.dateKey(sample), '2026-12-07');

const midnight = Solar.utcFromShanghai(2026, 12, 7, 0, 0, 0);
assert.strictEqual(Solar.dateKey(midnight), '2026-12-07');
assert.ok(Solar.formatClock(midnight).text.includes('00:00:00'));

const covered = Solar.termsCoveringDate('2026-12-07').map((term) => term.key);
assert.deepStrictEqual(covered.sort(), ['daxue', 'xiaoxue']);

const summer = Solar.dayLengthHours(39.9042, 90);
const winter = Solar.dayLengthHours(39.9042, 270);
assert.ok(summer > 14.5 && summer < 15.2, '夏至理论昼长 ' + summer);
assert.ok(winter > 9 && winter < 9.6, '冬至理论昼长 ' + winter);

const seg = Solar.segment(sample);
assert.strictEqual(seg.term.key, 'daxue');
assert.strictEqual(seg.next.key, 'dongzhi');
assert.ok(seg.start < sample && seg.end > sample);

console.log('节气核对通过，与公报最大相差 ' + worst.toFixed(1) + ' 秒。');
