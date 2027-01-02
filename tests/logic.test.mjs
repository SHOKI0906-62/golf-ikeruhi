import { test } from 'node:test'; import eq from 'node:assert/strict';
import * as l from '../docs/logic.js';
test('組の数え方', () => { for (const [n, s] of [[0,'まだいません'],[1,'あと3人で1組'],[2,'あと2人で1組'],[4,'ちょうど1組'],[5,'1組＋1人、あと3人で2組目'],[8,'ちょうど2組'],[9,'2組＋1人、あと3人で3組目']]) eq.equal(l.groupText(n), s); });
test('スコアの表示', () => { eq.equal(l.scoreText({ avg: '90台前半', last: 92, lastDate: '2026-01-10' }), '（平均90台前半・前回92 1/10）'); eq.equal(l.scoreText({ avg: '92' }), '（平均92）'); eq.equal(l.scoreText({ last: 92, lastDate: '2026-01-10' }), '（前回92 1/10）'); eq.equal(l.scoreText({}), ''); eq.equal(l.scoreText(undefined), ''); });
test('日本時間の日付・年またぎ', () => { eq.equal(l.jstDate(Date.parse('2026-12-31T15:00:00Z')), '2027-01-01'); eq.equal(l.addDays('2026-12-31', 1), '2027-01-01'); eq.equal(l.addMonths('2026-12', 1), '2027-01'); });
test('リンクと端末の判定', () => {
  const k = l.newKey(); eq.equal(k.length, 24); eq.equal(l.readLink('x https://e.com/?openExternalBrowser=1#i=' + k).invite, k); eq.equal(l.readLink('#h=' + k).handoff, k); eq.equal(l.readLink('abc').invite, null);
  const d = l.detect('Mozilla/5.0 (iPhone) Safari Line/14.0', false); eq.ok(d.line && d.ios && d.inApp); eq.ok(!l.detect('Mozilla/5.0 (Linux; Android 14) Chrome/120', false).inApp);
});
test('スコアの集計：直近5回の平均・伸び・3回未満', () => {
  eq.equal(l.roundStats({}), null);
  eq.deepEqual(l.roundStats({ '2026-02-01': 100, '2026-01-01': 110 }), { n: 2, avg: 105, last: 100, lastDate: '2026-02-01' });
  eq.deepEqual(l.roundStats({ '2026-01-01': 106, '2026-01-02': 104, '2026-01-03': 100 }), { n: 3, avg: 103.3, last: 100, lastDate: '2026-01-03', gain: 5 });
  const r = {}; [200, 90, 90, 90, 90, 90, 95].forEach((x, i) => { r['2026-03-0' + (i + 1)] = x; }); const s = l.roundStats(r); eq.equal(s.avg, 91); eq.equal(s.gain, -5);
});
test('ランキング：同じ値は同順位・3回未満と出ない人は載らない・伸びは良くなった人と直近90日だけ', () => {
  const m = (name, n, avg, gain, lastDate = '2026-06-01') => [name, { name, lastDate, rank: { n, avg, gain } }];
  const ms = new Map([m('a', 3, 90, 2), m('b', 5, 80, -1), m('c', 4, 90, 5), m('d', 2, 70), m('e', 9, 100, 9, '2026-01-01'), ['f', { name: 'f', avg: '60' }]]);
  eq.deepEqual(l.avgRanking(ms).map((x) => x.place + x.name), ['1b', '2a', '2c', '4e']); eq.deepEqual(l.gainRanking(ms, '2026-06-10').map((x) => x.place + x.name), ['1c', '2a']);
  eq.equal(l.scoreText({ avg: '90台', rank: { n: 3, avg: 91.5 }, last: 92, lastDate: '2026-01-10' }), '（平均91.5・前回92 1/10）');
});
test('招待リンク：紹介した人つき・なし・前のリンクも読める。文には名前を入れない', () => {
  const k = 'k'.repeat(24), u = 'https://e.com/?openExternalBrowser=1#i=' + k; eq.deepEqual(l.readLink(u + '.Abc123'), { by: 'Abc123', invite: k, handoff: null }); eq.deepEqual(l.readLink(u), { by: null, invite: k, handoff: null });
  const t = l.inviteText(u + '.Abc123'); eq.equal(l.readLink(t).by, 'Abc123'); eq.ok(t.includes('仲間内のアプリなので、一緒に回りたい人だけに送ってください') && !t.includes('ほかの人には送らないで'));
});
