// 本物のブラウザ(スマホの大きさ)で、練習用Firebaseにつないで操作する
import http from 'node:http'; import fs from 'node:fs'; import { createRequire } from 'node:module'; import eq from 'node:assert/strict';
import { ADMIN, jst } from './lib.mjs';
const { chromium, devices } = createRequire('/opt/')('playwright');
const root = new URL('../docs/', import.meta.url).pathname, shots = new URL('./shots/', import.meta.url).pathname; fs.mkdirSync(shots, { recursive: true });
const cfg = `export default {apiKey:'demo',authDomain:'demo-golf.firebaseapp.com',projectId:'demo-golf',appId:'x',emulator:true}`;
// Googleの選択画面だけは、この環境から外につながらないため代役を使う（ログイン後の判定は本物の練習用Firebase）
const { buildSync } = await import('esbuild');
const standin = buildSync({ stdin: { resolveDir: root + '../tests', contents: `export * from './firebase-entry.js'; import { signInWithCredential, GoogleAuthProvider } from 'firebase/auth';
  export const signInWithPopup = (a) => signInWithCredential(a, GoogleAuthProvider.credential(JSON.stringify({ sub: 'g-' + window.__email, email: window.__email, email_verified: true })));` }, bundle: true, format: 'esm', write: false }).outputFiles[0].text;
const types = { html: 'text/html', js: 'text/javascript', css: 'text/css', png: 'image/png', webmanifest: 'application/manifest+json' };
const srv = http.createServer((q, r) => { let p = new URL(q.url, 'http://x').pathname; if (p === '/') p = '/index.html'; if (p === '/config.js') { r.setHeader('content-type', 'text/javascript'); return r.end(cfg); }
  if (p === '/vendor/firebase.js' && (q.headers.cookie || '').includes('standin')) { r.setHeader('content-type', 'text/javascript'); return r.end(standin); }
  const f = root + p; if (!fs.existsSync(f)) { r.statusCode = 404; return r.end(); } r.setHeader('content-type', types[p.split('.').pop()]); r.end(fs.readFileSync(f)); }).listen(5055);
const B = 'http://127.0.0.1:5055/', T0 = jst(0), T1 = jst(1);
await fetch('http://127.0.0.1:8080/emulator/v1/projects/demo-golf/databases/(default)/documents', { method: 'DELETE' });
await fetch('http://127.0.0.1:9099/emulator/v1/projects/demo-golf/accounts', { method: 'DELETE', headers: { authorization: 'Bearer owner' } });
const br = await chromium.launch(), errs = [], asked = [];
const { defaultBrowserType: _, ...iphone } = devices['iPhone 13'];
const ctx = async (o = {}) => { const c = await br.newContext({ ...iphone, locale: 'ja-JP', timezoneId: 'Asia/Tokyo', ...o }); c.setDefaultTimeout(9000); return c; };
const open = async (c, url) => { const p = await c.newPage(); p.on('pageerror', (e) => errs.push(e.message)); p.on('dialog', (d) => { asked.push(d.message()); d.accept(); }); await p.goto(url); return p; };
const see = (p, t) => p.getByText(t).first().waitFor(); const btn = (p, n) => p.getByRole('button', { name: n, exact: true });
const card = (p, d) => p.locator(`#app .day[data-date="${d}"]`);
const num = (p, d, n) => card(p, d).locator('.num', { hasText: new RegExp(`^${n}人$`) }).waitFor();
let step = ''; const did = (s) => { console.log('✓ ' + s); step = s; };
try {
  // 管理者：Googleの選択画面(練習用)でログイン
  const cb = await ctx(); await cb.addCookies([{ name: 'standin', value: '1', url: B }]); const boss = await open(cb, B); await see(boss, '招待された人だけが使えます'); await boss.screenshot({ path: shots + 'landing.png' });
  const google = async (p, trigger, email) => { await p.evaluate((e) => { window.__email = e; }, email); await trigger(); };
  await google(boss, () => btn(boss, '管理者の方はこちら').click(), 'evil@example.com'); await see(boss, 'evil@example.com は管理者ではありません'); did('管理者でないGoogleアカウントは、はじかれる');
  await google(boss, () => btn(boss, '管理者の方はこちら').click(), ADMIN); await boss.getByLabel('名前').fill('テスト太郎'); await btn(boss, '参加する').click();
  await btn(boss, 'あとでやる').click(); await btn(boss, 'メニュー').click(); await btn(boss, '管理画面').click(); await btn(boss, '招待リンクを作る').click();
  const inv = decodeURIComponent((await boss.getByRole('link', { name: 'LINEで招待する' }).getAttribute('href')).split('text=')[1]).split('\n')[1];
  eq.match(inv, /\?openExternalBrowser=1#i=[\w-]{24}\.\w+$/); await boss.screenshot({ path: shots + 'admin.png' }); await btn(boss, '閉じる').click(); did('管理者が参加し、外のブラウザで開く招待リンクを作れる');

  // LINEの中
  const cl = await ctx({ userAgent: iphone.userAgent + ' Line/14.0.0' }), ln = await open(cl, inv); await see(ln, 'Safariで開いてください'); eq.equal(await ln.locator('input').count(), 0);
  eq.equal(await ln.getByRole('link', { name: 'Safariで開く' }).getAttribute('href'), inv); await ln.screenshot({ path: shots + 'line.png' }); did('LINEの中では名前欄を出さず、Safariへ案内する');

  // 仲間：Safariで参加 → ホーム画面(別の入れ物)
  const cf = await ctx(), f = await open(cf, inv); await f.getByLabel('名前').fill('テスト花子'); await f.screenshot({ path: shots + 'join.png' }); await btn(f, '参加する').click(); await see(f, 'これで名前を入れ直さずに使えます');
  const homeUrl = f.url(); eq.match(homeUrl, /#h=/); await f.screenshot({ path: shots + 'home.png' }); await btn(f, 'あとでやる').click(); await f.waitForFunction(() => !location.hash);
  const ch = await ctx(); await ch.addInitScript(() => Object.defineProperty(navigator, 'standalone', { value: true })); const home = await open(ch, homeUrl);
  await btn(home, 'メニュー').waitFor(); did('ホーム画面のアイコンから、名前なしで同じ人として入れる');
  await f.reload(); await card(f, T0).waitFor(); did('次に開いたときは、入力なしで入れる');

  // 全員が招待できる・紹介した人
  const invOf = async (p) => decodeURIComponent((await p.getByRole('link', { name: 'LINEで招待する' }).getAttribute('href')).split('text=')[1]);
  await btn(f, 'メニュー').click(); const text = await invOf(f), inv2 = text.split('\n')[1]; eq.ok(text.endsWith('仲間内のアプリなので、一緒に回りたい人だけに送ってください。')); eq.ok(!/テスト/.test(text)); eq.notEqual(inv2, inv); eq.equal(inv2.split('.').slice(0, -1).join('.'), inv.split('.').slice(0, -1).join('.'));
  eq.equal(await btn(f, '管理画面').count(), 0); await f.waitForTimeout(300); await f.screenshot({ path: shots + 'menu.png' });
  const cg = await ctx(), g = await open(cg, inv2); await g.getByLabel('名前').fill('テスト次郎'); await btn(g, '参加する').click(); await btn(g, 'あとでやる').click();
  await btn(boss, 'メニュー').click(); await btn(boss, '管理画面').click(); await see(boss, /^テスト花子さんの紹介・\d+\/\d+ 参加$/); await see(boss, /^テスト太郎さんの紹介・\d+\/\d+ 参加$/); await boss.waitForTimeout(300); await boss.screenshot({ path: shots + 'admin.png' }); did('仲間のリンクでも参加でき、誰の紹介かが管理画面に出る');
  await btn(f, 'メンバー').click(); await see(f, 'メンバー（3人）'); eq.deepEqual(await f.locator('dialog .member b').allInnerTexts(), ['テスト花子', 'テスト次郎', 'テスト太郎'].sort((a, b) => a.localeCompare(b, 'ja'))); const ml = await f.locator('dialog').innerText(); eq.ok(!/紹介|参加|外す/.test(ml)); await f.waitForTimeout(300); await f.screenshot({ path: shots + 'members.png' });
  await btn(f, '閉じる').click(); await btn(f, 'メニュー').click(); did('メンバー一覧は全員が見られて、名前だけが出る');
  await btn(boss, '招待リンクを新しくする').click(); await f.waitForFunction((o) => !document.querySelector('[data-invite]').href.includes(o), inv.split('#i=')[1].slice(0, 24)); const inv3 = (await invOf(f)).split('\n')[1];
  const co = await ctx(), old = await open(co, inv2); await old.getByLabel('名前').fill('だれか'); await btn(old, '参加する').click(); await see(old, 'この招待リンクは古いようです'); await co.close(); did('管理者が新しくすると、仲間の開いたままのボタンも新しいリンクに変わり、前のリンクは使えない');
  await boss.locator('.member', { hasText: 'テスト次郎' }).getByRole('button', { name: '外す' }).click(); await see(g, '今はメンバーに入っていません'); await see(boss, '新しい招待リンクにしました'); eq.ok(asked.some((t) => t.includes('招待リンクも新しくしますか？'))); eq.equal(await g.locator('[data-invite]').count(), 0);
  await f.waitForFunction((o) => !document.querySelector('[data-invite]').href.includes(o), inv3.split('#i=')[1].slice(0, 24)); await btn(f, '閉じる').click(); await btn(boss, '閉じる').click(); did('外すと「リンクも新しくしますか？」と聞き、新しくできる。外された人は招待できない');

  // アイコンを新しくする（ホーム画面 → Safari → 新しいアイコン）
  await ch.grantPermissions(['clipboard-read', 'clipboard-write']); await btn(home, 'メニュー').click(); await btn(home, 'アイコンを新しくする').click(); await home.waitForTimeout(300); await btn(home, '自分専用リンクをコピー').click(); await home.screenshot({ path: shots + 'newicon.png' }); const mv = await home.evaluate(() => navigator.clipboard.readText()); eq.match(mv, /#h=/); await btn(home, '閉じる').click();
  const cs = await ctx(), sf = await open(cs, mv); await btn(sf, 'メニュー').click(); eq.equal(await sf.locator('link[rel=manifest]').count(), 0); await btn(sf, 'ホーム画面に追加する').click(); await see(sf, 'これで名前を入れ直さずに使えます'); const mv2 = sf.url(); const cn = await ctx(); await cn.addInitScript(() => Object.defineProperty(navigator, 'standalone', { value: true })); const nw = await open(cn, mv2); await btn(nw, 'メニュー').click(); await btn(nw, '自分のプロフィール').click(); eq.equal(await nw.getByLabel('名前').inputValue(), 'テスト花子'); await cs.close(); await cn.close(); did('古いアイコン → Safari → 新しいアイコンへ、名前の入れ直しなしで移れる');

  // 行けます・同伴・メモ・取り消し
  await card(boss, T0).getByRole('button', { name: '行けます' }).click(); await num(boss, T0, 1); await card(boss, T0).getByRole('button', { name: '＋1' }).click(); await num(f, T0, 2);
  await card(f, T0).getByText('テスト太郎 ＋1').waitFor(); await card(f, T0).getByText('あと2人で1組').waitFor();
  eq.equal(await f.getByText('LINEで知らせる').count(), 0); did('行けます・＋1が、ほかの人の画面に出る');
  await card(home, T0).getByRole('button', { name: '行けます' }).click(); await num(boss, T0, 3); await card(home, T0).getByRole('button', { name: '＋2' }).click(); await num(boss, T0, 5); await see(boss, '1組＋1人、あと3人で2組目');
  await card(home, T0).getByLabel('一言メモ').fill('午後だけ'); await card(home, T0).getByRole('button', { name: '保存' }).click(); await card(boss, T0).getByText('午後だけ').waitFor();
  await card(f, T0).getByRole('button', { name: /取り消し/ }).waitFor(); did('5人目から2組目・メモ・Safariとホーム画面で同じ人（二重にならない）');
  await card(boss, T1).getByRole('button', { name: '行けます' }).click(); await num(boss, T1, 1); await card(boss, T1).getByRole('button', { name: /取り消し/ }).click(); await num(f, T1, 0); did('もう一度押すと取り消し');

  // いけるかも
  await card(boss, T1).getByRole('button', { name: 'いけるかも' }).click(); await card(f, T1).getByText('△ いけるかも 1人').waitFor(); await num(f, T1, 0);
  await card(boss, T1).getByRole('button', { name: '＋1' }).click(); await card(f, T1).getByText('△ いけるかも 2人').waitFor(); await num(f, T1, 0);
  await card(boss, T1).getByLabel('一言メモ').fill('仕事しだい'); await card(boss, T1).getByRole('button', { name: '保存' }).click(); await card(f, T1).getByText('仕事しだい').waitFor(); await boss.waitForTimeout(400);
  await card(f, T1).getByRole('button', { name: '行けます' }).click(); await num(boss, T1, 1); eq.equal(await card(boss, T1).locator('.people').first().locator('b').first().innerText(), 'テスト花子');
  if (T1.slice(0, 7) !== T0.slice(0, 7)) await btn(boss, '次の月').click(); await boss.locator(`[data-cal="${T1}"]`, { hasText: '△2' }).waitFor(); await boss.evaluate(() => scrollTo(0, 0)); await boss.waitForTimeout(300); await boss.screenshot({ path: shots + 'maybe.png', fullPage: true });
  await card(boss, T1).getByRole('button', { name: '行けますに変える' }).click(); await num(f, T1, 3); await card(f, T1).getByText('仕事しだい').waitFor(); eq.equal(await card(f, T1).getByText('△').count(), 0);
  await card(boss, T1).getByRole('button', { name: 'いけるかもに変える' }).click(); await num(f, T1, 1); await card(boss, T1).getByRole('button', { name: /取り消し/ }).click(); await card(f, T1).getByRole('button', { name: /取り消し/ }).click(); await num(boss, T1, 0); did('いけるかも：人数に入らない・下に出る・1回で切りかえ・取り消し');

  // スコア・ランキング
  const prof = async (v) => { await btn(boss, 'メニュー').click(); await btn(boss, '自分のプロフィール').click(); await boss.getByLabel('だいたいの平均スコア').fill(v); await btn(boss, '保存').last().click(); await see(boss, '保存しました'); await btn(boss, '閉じる').click(); };
  const dayText = (p, t) => p.locator('dialog').getByText(t, { exact: true }).waitFor(), openT0 = (p) => p.locator(`[data-cal="${T0}"]`).click();
  await prof('90台前半'); await openT0(f); await dayText(f, '（平均90台前半）'); eq.equal(await f.locator('#app .score').count(), 0); eq.equal(await f.locator('dialog li', { hasText: 'テスト花子' }).locator('.score').innerText(), ''); await btn(f, '閉じる').click(); did('自由に書く平均は、日付の先だけに出る');
  const scores = async (p) => { await btn(p, 'メニュー').click(); await btn(p, 'スコア・ランキング').click(); await p.getByText('自分の記録').waitFor(); };
  const add = async (p, v, n, count) => { await p.getByLabel('スコア（18ホール）').fill(v); await p.getByLabel('ラウンドした日').fill(jst(n)); await btn(p, 'スコアを入れる').click(); if (count) await p.getByText(`全部で${count}回`).waitFor(); };
  await scores(boss); await scores(f); await add(boss, '45', -9); await see(boss, '50〜200の数字'); await add(boss, '９０', 2); await see(boss, '今日までの日付');
  await add(boss, '９０', -9, 1); await add(boss, '92', -8, 2); await add(boss, '94', -7, 3); await boss.waitForTimeout(500);
  eq.ok(!/テスト太郎/.test(await f.locator('dialog').innerText())); await btn(f, '閉じる').click(); await openT0(f); await dayText(f, '（平均90台前半）'); await btn(f, '閉じる').click(); did('スコアを入れただけでは、仲間には見えない');
  await scores(f); await btn(boss, 'ランキングに出る').click(); const rank = (p, t) => p.locator('.rank', { has: p.getByRole('heading', { name: t }) }); await rank(f, 'アベレージ').locator('li', { hasText: 'テスト太郎' }).getByText('92', { exact: true }).waitFor(); eq.equal(await rank(f, '伸びた人').locator('li').count(), 0); did('「ランキングに出る」で平均が載る。伸びていない人は「伸びた人」に出ない');
  await btn(f, 'ランキングに出る').click(); await add(f, '108', -6, 1); await f.getByText('もうすぐ登場：テスト花子（あと2回）').waitFor(); await add(f, '106', -5, 2); await add(f, '100', -4, 3); await rank(boss, '伸びた人').locator('li', { hasText: 'テスト花子' }).getByText('7打アップ').waitFor();
  eq.deepEqual(await rank(boss, 'アベレージ').locator('li b').allInnerTexts(), ['テスト太郎', 'テスト花子']); await boss.waitForTimeout(3600); await boss.screenshot({ path: shots + 'rank1.png' });
  await scores(home); await home.getByText('全部で3回').waitFor(); await home.waitForTimeout(300); await home.locator('dialog').evaluate((d) => d.scrollTo(0, 9999)); await home.screenshot({ path: shots + 'rank2.png' }); await btn(home, '閉じる').click(); did('伸びた人・順位・ホーム画面側にも同じ記録');
  await home.waitForTimeout(100); await scores(home); await home.evaluate(() => { const b = [...document.querySelectorAll('dialog button')], k = (t) => b.find((x) => x.textContent === t); k('ランキングに出るのをやめる').click(); document.querySelector('dialog input[inputmode]').value = '111'; document.querySelector('dialog input[type=date]').value = '2026-01-05'; k('スコアを入れる').click(); }); await home.getByText('全部で4回').waitFor(); await home.getByText('ランキングには出ていません').waitFor(); await btn(home, 'ランキングに出る').click(); await home.getByText('✓ ランキングに出ています').waitFor(); await btn(home, '閉じる').click(); did('続けて押しても、両方とも保存される');
  await add(boss, '88', -7, 3); await boss.getByText('平均 90（').waitFor(); await btn(boss, '閉じる').click(); await openT0(boss); await dayText(boss, `（平均90・前回88 ${+jst(-7).slice(5, 7)}/${+jst(-7).slice(8)}）`); await boss.screenshot({ path: shots + 'day.png' }); await btn(boss, '閉じる').click(); did('同じ日は上書き・名前の横も自動の平均になる');
  await scores(boss); await boss.getByRole('button', { name: /のスコアを消す/ }).first().click(); await boss.getByText('全部で2回').waitFor(); await rank(f, 'アベレージ').locator('li', { hasText: 'テスト太郎' }).waitFor({ state: 'detached' }); await btn(boss, 'ランキングに出るのをやめる').click(); await boss.getByText('ランキングには出ていません').waitFor(); await f.waitForFunction(() => !document.querySelector('dialog').innerText.includes('テスト太郎')); await btn(boss, '閉じる').click(); await btn(f, '閉じる').click(); did('消す・やめるで、仲間の画面からも消える');
  // 日付の先からも書ける・予定を先の日にも
  const D5 = jst(1); await home.locator(`[data-cal="${D5}"]`).count() || await btn(home, '次の月').click(); await home.locator(`[data-cal="${D5}"]`).click(); await home.locator('dialog').getByRole('button', { name: '行けます' }).click(); await num(boss, T1, 1); await btn(home, '閉じる').click(); did('カレンダーの日付からも書ける');
  await boss.evaluate(() => scrollTo(0, 0)); await boss.waitForTimeout(300); await boss.screenshot({ path: shots + 'main.png', fullPage: true });
  eq.ok(await boss.evaluate(() => document.documentElement.scrollWidth <= innerWidth), '横にはみ出さない');

  // 名前と招待のない人
  const cx = await ctx(), x = await open(cx, B); await see(x, '招待された人だけが使えます'); eq.ok(!/テスト太郎|テスト花子/.test(await x.content()));
  await x.goto(B + '#i=' + 'w'.repeat(24)); await x.getByLabel('名前').fill('だれか'); await btn(x, '参加する').click(); await see(x, 'この招待リンクは古いようです'); eq.ok(!/テスト太郎|テスト花子/.test(await x.content())); did('招待のない人・間違ったコードの人には、何も見えない');
  await x.goto('about:blank'); await x.goto(homeUrl); await see(x, '時間切れか使用ずみ'); did('使用ずみの引き継ぎリンクは使えない');

  // 削除
  await btn(boss, 'メニュー').click(); await btn(boss, '管理画面').click(); await btn(boss, '外す').click(); await see(boss, '新しい招待リンクにしました'); const invNew = (await invOf(boss)).split('\n')[1]; await btn(boss, '閉じる').click(); await num(boss, T0, 2); await num(boss, T1, 0);
  for (const p of [f, home]) await see(p, '今はメンバーに入っていません'); did('外すと、今日からの予定と同伴者も消え、本人の画面もすぐ閉じる');
  await f.goto('about:blank'); await f.goto(invNew); await f.getByLabel('名前').fill('テスト花子'); await btn(f, '参加する').click(); await btn(f, 'あとでやる').click(); await num(f, T0, 2); did('入り直しても人数は二重にならない');

  // Android
  const { defaultBrowserType: __, ...px } = devices['Pixel 7']; const ca = await ctx(px), an = await open(ca, invNew); await an.getByLabel('名前').fill('あんど'); await btn(an, '参加する').click(); await btn(an, 'メニュー').click(); await btn(an, 'ホーム画面に追加する').click(); await see(an, 'Chromeの右上'); const icons = (p) => p.evaluate(() => [...document.querySelectorAll('link[rel*=icon]')].map((l) => l.getAttribute('href')).join()); eq.equal(await icons(an), 'icon-tab-iku-192.png,icon-tab-iku-32.png,icon-tab-iku-96.png,icon-tab-iku-192.png'); eq.ok((await icons(f)).startsWith('icon-golf-ikeru-180.png,')); const mf = await an.evaluate(async () => { const r = await (await fetch(document.querySelector('link[rel=manifest]').href)).json(); return Promise.all(r.icons.map(async (i) => { const b = await createImageBitmap(await (await fetch(i.src)).blob()); return [i.purpose, `${b.width}x${b.height}` === i.sizes]; })); }); eq.deepEqual(mf.map(String), ['any,true', 'any,true', 'maskable,true', 'maskable,true']); did('Androidでも参加できる・丸いアイコン用の画像もある');
  eq.deepEqual(errs, []); console.log('ALL OK');
} catch (e) { console.log('✗ 「' + step + '」の次で失敗\n', e.message.slice(0, 900), errs); let i = 0; for (const c of br.contexts()) for (const p of c.pages()) await p.screenshot({ path: `${shots}fail${i++}.png` }).catch(() => {}); process.exitCode = 1; }
await br.close(); srv.close();
