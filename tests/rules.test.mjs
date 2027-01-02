// 鍵（セキュリティルール）のテスト。画面を通さず、直接データベースへ読み書きして確かめる
import { test, before, beforeEach, after } from 'node:test';
import { initializeTestEnvironment, assertFails as no, assertSucceeds as ok } from '@firebase/rules-unit-testing';
import { doc, getDoc, getDocs, setDoc, updateDoc, deleteDoc, collection, query, where, writeBatch, serverTimestamp, deleteField, Timestamp } from 'firebase/firestore';
import { rules, ADMIN, jst } from './lib.mjs';
const CODE = 'c'.repeat(24), KEY = 'k'.repeat(24), D = jst(3);
let T, anon, out, a, b, boss;
const user = (id, t) => T.authenticatedContext(id, t ?? { firebase: { sign_in_provider: 'anonymous' } }).firestore();
const google = (email, over = {}) => ({ email, email_verified: true, firebase: { sign_in_provider: 'google.com' }, ...over });
const raw = (f) => T.withSecurityRulesDisabled((c) => f(c.firestore()));
const entry = (id, date = D, x = {}) => ({ date, memberId: id, name: id, guests: 0, memo: '', updatedAt: serverTimestamp(), ...x });
const put = (db, id, date = D, x = {}) => setDoc(doc(db, 'entries', `${date}_${id}`), entry(id, date, x));
const join = (db, id, dev, name = id) => { const w = writeBatch(db); if (dev) w.set(doc(db, 'devices', id), dev); w.set(doc(db, 'members', id), { name, joinedAt: serverTimestamp() }); return w.commit(); };
before(async () => { T = await initializeTestEnvironment({ projectId: 'demo-rules', firestore: { rules, host: '127.0.0.1', port: 8080 } }); });
after(() => T.cleanup());
beforeEach(async () => {
  await T.clearFirestore();
  await raw(async (db) => {
    await setDoc(doc(db, 'config/invite'), { code: CODE });
    for (const id of ['a', 'b']) {
      await setDoc(doc(db, 'devices', id), { memberId: id, code: CODE });
      await setDoc(doc(db, 'members', id), { name: id, joinedAt: Timestamp.now(), avg: '92' });
      await setDoc(doc(db, 'scores', id), { rounds: { '2026-01-10': 92 }, share: false });
      await setDoc(doc(db, 'entries', `${D}_${id}`), { ...entry(id), updatedAt: Timestamp.now() });
    }
    await setDoc(doc(db, 'handoffs', KEY), { memberId: 'a', createdAt: Timestamp.now() });
  });
  anon = T.unauthenticatedContext().firestore(); out = user('x'); a = user('a'); b = user('b'); boss = user('boss', google(ADMIN));
});
const wall = async (db) => {
  await no(getDocs(collection(db, 'members'))); await no(getDoc(doc(db, 'members/a')));
  await no(getDocs(collection(db, 'entries'))); await no(getDoc(doc(db, `entries/${D}_a`)));
  await no(getDocs(query(collection(db, 'entries'), where('date', '==', D))));
  await no(getDoc(doc(db, 'config/invite'))); await no(getDocs(collection(db, 'config'))); await no(getDoc(doc(db, 'config/admin'))); await no(getDocs(collection(db, 'devices'))); await no(getDoc(doc(db, 'devices/a')));
  await no(getDocs(collection(db, 'handoffs')));
  await no(getDocs(collection(db, 'scores'))); await no(getDoc(doc(db, 'scores/a'))); await no(setDoc(doc(db, 'scores/a'), { rounds: {}, share: true })); await no(setDoc(doc(db, 'scores/x'), { rounds: {}, share: true })); await no(deleteDoc(doc(db, 'scores/a')));
  await no(updateDoc(doc(db, 'members/a'), { rank: { n: 3, avg: 80 } }));
  await no(put(db, 'x')); await no(put(db, 'a')); await no(deleteDoc(doc(db, `entries/${D}_a`)));
  await no(updateDoc(doc(db, 'members/a'), { avg: '80' })); await no(deleteDoc(doc(db, 'members/a')));
  await no(setDoc(doc(db, 'config/invite'), { code: 'z'.repeat(24) })); await no(setDoc(doc(db, 'other/x'), { a: 1 }));
};
test('ログインなしの人：何も見られない・書けない', () => wall(anon));
test('招待なしの人：何も見られない・書けない（スコアも）', () => wall(out));
test('管理者でないGoogleアカウント：何も見られない・書けない', () => wall(user('x', google('evil@example.com'))));
test('管理者のメールを名乗るだけの人：未確認メールやGoogle以外は通らない', async () => {
  await wall(user('x', google(ADMIN, { email_verified: false })));
  await wall(user('x', google(ADMIN, { firebase: { sign_in_provider: 'password' } })));
});
test('招待なしの参加：コードなし・間違い・部分だけの書き込みは全部だめ', async () => {
  await no(join(out, 'x', { memberId: 'x' })); await no(join(out, 'x', { memberId: 'x', code: 'w'.repeat(24) }));
  await no(join(out, 'x', null)); await no(setDoc(doc(out, 'devices/x'), { memberId: 'x', code: CODE }));
  await no(setDoc(doc(out, 'devices/x'), { memberId: 'a' })); await no(setDoc(doc(out, 'devices/x'), { memberId: 'a', code: CODE }));
  await raw((db) => deleteDoc(doc(db, 'config/invite'))); await no(join(out, 'x', { memberId: 'x', code: CODE }));
});
test('正しい招待コード：名前だけで参加でき、見られる', async () => {
  await ok(join(out, 'x', { memberId: 'x', code: CODE })); await ok(getDocs(collection(out, 'members'))); await ok(put(out, 'x'));
  await ok(getDoc(doc(out, 'config/invite')));
});
test('名前が空・長すぎる・余計な項目つきの参加はだめ', async () => {
  await no(join(out, 'x', { memberId: 'x', code: CODE }, '')); await no(join(out, 'x', { memberId: 'x', code: CODE }, 'あ'.repeat(21)));
});
test('自分の予定：書ける・変えられる・消せる', async () => {
  await ok(put(a, 'a', D, { guests: 3, memo: '午後だけ' })); await ok(put(a, 'a', jst(0))); await ok(deleteDoc(doc(a, `entries/${D}_a`)));
  await ok(deleteDoc(doc(a, `entries/${D}_a`)));
});
test('いけるかも：自分の分は入れられる・行けますに変えられる。他人の分と招待なしはだめ', async () => {
  await ok(put(a, 'a', D, { maybe: true, guests: 1 })); await ok(put(a, 'a', D)); await ok(put(a, 'a', D, { maybe: false }));
  await no(put(a, 'b', D, { maybe: true })); await no(updateDoc(doc(a, `entries/${D}_b`), { maybe: true })); await no(updateDoc(doc(boss, `entries/${D}_a`), { maybe: true }));
  await no(put(out, 'x', D, { maybe: true })); await no(put(anon, 'x', D, { maybe: true }));
});
test('他人の予定：書けない・変えられない・消せない', async () => {
  await no(put(a, 'b', D, { memo: 'いたずら' })); await no(updateDoc(doc(a, `entries/${D}_b`), { guests: 3 })); await no(deleteDoc(doc(a, `entries/${D}_b`)));
  await no(setDoc(doc(a, `entries/${D}_a2`), entry('a'))); await no(put(a, 'a', D, { name: 'b' }));
});
test('おかしな予定：同伴4人・マイナス・長いメモ・過去・変な日付・余計な項目はだめ', async () => {
  for (const x of [{ guests: 4 }, { guests: -1 }, { guests: 1.5 }, { guests: '1' }, { memo: 'あ'.repeat(41) }, { memo: 1 }, { extra: 1 }, { maybe: 'yes' }, { maybe: 1 }, { updatedAt: Timestamp.fromMillis(0) }]) await no(put(a, 'a', D, x));
  await no(put(a, 'a', jst(-1))); await no(put(a, 'a', '2099-13-01')); await no(put(a, 'a', 'zzz'));
});
test('スコア：本人は入れられる・変えられる・空欄に戻せる', async () => {
  const m = doc(a, 'members/a');
  await ok(updateDoc(m, { avg: '90台前半' })); await ok(updateDoc(m, { last: 92, lastDate: '2026-01-10' }));
  await ok(updateDoc(m, { avg: deleteField(), last: deleteField(), lastDate: deleteField() })); await ok(getDoc(doc(b, 'members/a')));
});
test('スコア：他人の分は、仲間も管理者も変えられない', async () => {
  for (const db of [b, boss]) { await no(updateDoc(doc(db, 'members/a'), { avg: '120' })); await no(updateDoc(doc(db, 'members/a'), { last: 120, lastDate: '2026-01-10' })); await no(updateDoc(doc(db, 'members/a'), { avg: deleteField() })); }
});
test('スコア：おかしな値はだめ（文字・範囲外・日付なし・スコアなし・長すぎ・余計な項目）', async () => {
  const day = { lastDate: '2026-01-10' };
  for (const x of [{ last: '92', ...day }, { last: 5, ...day }, { last: 251, ...day }, { last: 92.5, ...day }, { last: 92 }, day, { last: 92, lastDate: '1/10' }, { avg: '' }, { avg: 'あ'.repeat(13) }, { avg: 92 }, { rank: 1 }, { joinedAt: serverTimestamp() }]) await no(updateDoc(doc(a, 'members/a'), x));
});
test('過去のスコア：見る・変えるは本人だけ。仲間も管理者も見られない', async () => {
  const s = { rounds: { '2026-01-10': 92, '2026-02-10': 90 }, share: true };
  await ok(getDoc(doc(a, 'scores/a'))); await ok(setDoc(doc(a, 'scores/a'), s));
  for (const db of [b, boss]) { await no(getDoc(doc(db, 'scores/a'))); await no(getDocs(collection(db, 'scores'))); await no(setDoc(doc(db, 'scores/a'), s)); }
  await no(getDocs(collection(a, 'scores'))); await no(deleteDoc(doc(b, 'scores/a'))); await ok(deleteDoc(doc(boss, 'scores/a')));
  const many = Object.fromEntries(Array.from({ length: 401 }, (_, i) => ['k' + i, 90]));
  for (const x of [{ rounds: 1, share: true }, { rounds: {}, share: 'x' }, { rounds: {} }, { ...s, extra: 1 }, { rounds: many, share: true }]) await no(setDoc(doc(a, 'scores/a'), x));
});
test('ランキングの集計：本人だけが出せる・やめられる。おかしな値はだめ', async () => {
  const r = { n: 3, avg: 91.5, gain: -2.5 }; await ok(updateDoc(doc(a, 'members/a'), { rank: r, last: 92, lastDate: '2026-01-10' })); await ok(updateDoc(doc(a, 'members/a'), { rank: { n: 1, avg: 92 } }));
  for (const db of [b, boss]) { await no(updateDoc(doc(db, 'members/a'), { rank: r })); await no(updateDoc(doc(db, 'members/a'), { rank: deleteField() })); }
  for (const x of [1, { n: 3 }, { avg: 90 }, { n: 0, avg: 90 }, { n: 1.5, avg: 90 }, { n: 3, avg: '90' }, { n: 3, avg: 5 }, { ...r, gain: 'x' }, { ...r, gain: 999 }, { ...r, extra: 1 }]) await no(updateDoc(doc(a, 'members/a'), { rank: x }));
  await ok(updateDoc(doc(a, 'members/a'), { rank: deleteField() }));
});
test('メンバー削除：仲間はできない、管理者はできる', async () => {
  await no(deleteDoc(doc(a, 'members/b'))); await no(deleteDoc(doc(a, 'members/a')));
  await ok(getDocs(query(collection(boss, 'entries'), where('memberId', '==', 'b'))));
  const w = writeBatch(boss); w.delete(doc(boss, `entries/${D}_b`)); w.delete(doc(boss, 'scores/b')); w.delete(doc(boss, 'members/b')); await ok(w.commit());
  await no(getDoc(doc(b, 'scores/b')));
});
test('管理者でも、他人の予定の書きかえはできない', async () => { await no(updateDoc(doc(boss, `entries/${D}_a`), { guests: 3 })); });
test('外された人：見られない・書けない。古い招待コードでは戻れない', async () => {
  await ok(deleteDoc(doc(boss, 'members/b')));
  await no(getDocs(collection(b, 'entries'))); await no(put(b, 'b')); await no(deleteDoc(doc(b, `entries/${D}_a`)));
  await ok(setDoc(doc(boss, 'config/invite'), { code: 'n'.repeat(24) }));
  await no(join(b, 'b', null)); await no(join(b, 'b', { memberId: 'b', code: CODE })); await ok(join(b, 'b', { memberId: 'b', code: 'n'.repeat(24) }));
});
test('招待コード：参加中の人は読める。変えられるのは管理者だけ。外された人は読めない', async () => {
  await ok(getDoc(doc(a, 'config/invite'))); await no(deleteDoc(doc(a, 'config/invite'))); await no(getDocs(collection(a, 'config'))); await no(getDoc(doc(a, 'config/admin'))); await ok(getDoc(doc(boss, 'config/admin'))); await no(setDoc(doc(boss, 'config/admin'), { x: 1 }));
  await ok(deleteDoc(doc(boss, 'members/b'))); await no(getDoc(doc(b, 'config/invite'))); await no(setDoc(doc(a, 'config/invite'), { code: 'n'.repeat(24) })); await ok(getDoc(doc(boss, 'config/invite')));
  await no(setDoc(doc(boss, 'config/invite'), { code: 'short' }));
});
test('紹介した人：今いるメンバーだけ記録できる。あとから変えられない', async () => {
  const j = (by, code = CODE) => { const w = writeBatch(out); w.set(doc(out, 'devices/x'), { memberId: 'x', code }); w.set(doc(out, 'members/x'), { name: 'x', joinedAt: serverTimestamp(), by }); return w.commit(); };
  for (const by of ['zzz', 'x', 1, '']) await no(j(by)); await no(j('a', 'w'.repeat(24))); await ok(j('a'));
  for (const db of [out, a, boss]) { await no(updateDoc(doc(db, 'members/x'), { by: 'b' })); await no(updateDoc(doc(db, 'members/x'), { by: deleteField() })); } await no(updateDoc(doc(a, 'members/a'), { by: 'b' }));
});
test('管理者は招待なしで参加できる', () => ok(join(boss, 'boss', { memberId: 'boss' })));
const redeem = (db, id, m = 'a', key = KEY) => { const w = writeBatch(db); w.set(doc(db, 'devices', id), { memberId: m, handoff: key }); w.delete(doc(db, 'handoffs', key)); return w.commit(); };
test('引き継ぎ：鍵があれば同じ人として入れる。1回だけ', async () => {
  await ok(redeem(out, 'x')); await ok(put(out, 'a', D, { memo: 'ホーム画面から' })); await no(put(out, 'x')); await no(redeem(user('y'), 'y'));
});
test('引き継ぎ：別人の指定・1時間すぎ・他人用の鍵づくりはだめ', async () => {
  await no(redeem(out, 'x', 'b'));
  await raw((db) => setDoc(doc(db, 'handoffs', KEY), { memberId: 'a', createdAt: Timestamp.fromMillis(Date.now() - 61 * 6e4) })); await no(redeem(out, 'x'));
  const h = (db, m) => setDoc(doc(db, 'handoffs', 'q'.repeat(24)), { memberId: m, createdAt: serverTimestamp() });
  await no(h(out, 'a')); await no(h(a, 'b')); await ok(h(a, 'a'));
});
