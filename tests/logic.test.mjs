import { test } from 'node:test'; import eq from 'node:assert/strict';
import * as l from '../docs/logic.js';
test('組の数え方', () => { for (const [n, s] of [[0,'まだいません'],[1,'あと3人で1組'],[2,'あと2人で1組'],[4,'ちょうど1組'],[5,'1組＋1人、あと3人で2組目'],[8,'ちょうど2組'],[9,'2組＋1人、あと3人で3組目']]) eq.equal(l.groupText(n), s); });
test('LINEの文', () => eq.equal(l.lineText('2026-01-10', 2, true, 'U'), '1/10 行けます（今2人、あと2人で1組）\nU'));
test('スコアの表示', () => { eq.equal(l.scoreText({ avg: '90台前半', last: 92, lastDate: '2026-01-10' }), '（平均90台前半・前回92 1/10）'); eq.equal(l.scoreText({ avg: '92' }), '（平均92）'); eq.equal(l.scoreText({ last: 92, lastDate: '2026-01-10' }), '（前回92 1/10）'); eq.equal(l.scoreText({}), ''); eq.equal(l.scoreText(undefined), ''); });
test('日本時間の日付・年またぎ', () => { eq.equal(l.jstDate(Date.parse('2026-12-31T15:00:00Z')), '2027-01-01'); eq.equal(l.addDays('2026-12-31', 1), '2027-01-01'); eq.equal(l.addMonths('2026-12', 1), '2027-01'); });
test('リンクと端末の判定', () => {
  const k = l.newKey(); eq.equal(k.length, 24); eq.equal(l.readLink('x https://e.com/?openExternalBrowser=1#i=' + k).invite, k); eq.equal(l.readLink('#h=' + k).handoff, k); eq.equal(l.readLink('abc').invite, null);
  const d = l.detect('Mozilla/5.0 (iPhone) Safari Line/14.0', false); eq.ok(d.line && d.ios && d.inApp); eq.ok(!l.detect('Mozilla/5.0 (Linux; Android 14) Chrome/120', false).inApp);
});
