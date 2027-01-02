import * as fb from './vendor/firebase.js';
import config from './config.js';
import { jstDate, addDays, addMonths, weekday, shortDate, longDate, total, groupText, scoreText, NEED, roundStats, avgRanking, gainRanking, newKey, readLink, inviteText, detect } from './logic.js';

const $ = (id) => document.getElementById(id);
const app = $('app'), sheet = $('sheet'), sheetBody = $('sheetBody');
const env = detect(navigator.userAgent, navigator.standalone === true || matchMedia('(display-mode: standalone)').matches, navigator.maxTouchPoints);
const base = location.origin + location.pathname.replace(/index\.html$/, '');
const appLink = base + '?openExternalBrowser=1';

// 文字は必ずテキストとして入れる（HTMLとして解釈させない）
function h(tag, props = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v === undefined || v === null || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else el.setAttribute(k, v === true ? '' : v);
  }
  el.append(...kids.flat().filter((k) => k !== null && k !== undefined && k !== false));
  return el;
}
let toastTimer;
function toast(msg) {
  // 開いているダイアログより手前に出す
  (sheet.open ? sheet : document.body).append($('toast'));
  $('toast').textContent = msg;
  $('toast').classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => $('toast').classList.remove('show'), 3500);
}
async function copy(text) {
  try { await navigator.clipboard.writeText(text); toast('コピーしました'); }
  catch { prompt('長押しでコピーしてください', text); }
}
const denied = (e) => e?.code === 'permission-denied';
const setHash = (hash) => history.replaceState(null, '', location.pathname + location.search + hash);

let auth, db, user = null, myId = null, admin = false, invite = null;
let entries = [], members = new Map(), membersReady = false, entriesReady = false;
let month = jstDate().slice(0, 7), openDate = null, onMembers = null, stops = [];
const ref = (...p) => fb.doc(db, ...p);

/* ---------- 起動 ---------- */
let bootNo = 0;
async function boot(notice) {
  const no = ++bootNo;
  stops.forEach((s) => s()); stops = [];
  if (sheet.open) sheet.close();
  myId = null; admin = false; invite = null;
  if (env.inApp) return showInApp();
  try {
    if (user) {
      const [id, isAdm] = await Promise.all([findMember(), checkAdmin()]);
      if (no !== bootNo) return;
      myId = id; admin = isAdm;
    }
    const link = readLink(location.hash);
    if (!myId && link.handoff) {
      const r = await redeem(link.handoff);
      if (no !== bootNo) return;
      if (r) { myId = r; setHash(''); toast('引き継ぎました'); }
      else notice = 'この引き継ぎは、時間切れか使用ずみです。';
    }
    if (myId) { if (location.hash) setHash(''); return start(); }
    if (link.invite || admin) return showJoin(link, notice);
    showLanding(notice);
  } catch (e) {
    console.error(e);
    if (no === bootNo) showRetry();
  }
}
async function findMember() {
  const d = await fb.getDoc(ref('devices', user.uid));
  if (!d.exists()) return null;
  try {
    const m = await fb.getDoc(ref('members', d.data().memberId));
    return m.exists() ? m.id : null;
  } catch (e) { if (denied(e)) return null; throw e; }
}
async function checkAdmin() {
  if (user.isAnonymous) return false;
  try { await fb.getDoc(ref('config', 'admin')); return true; }
  catch (e) { if (denied(e)) return false; throw e; }
}
async function ensureUser() {
  if (!user) user = (await fb.signInAnonymously(auth)).user;
}

/* ---------- 引き継ぎ（名前の入れ直しを防ぐ） ---------- */
async function makeHandoff() {
  const key = newKey();
  await fb.setDoc(ref('handoffs', key), { memberId: myId, createdAt: fb.serverTimestamp() });
  return key;
}
async function redeem(key) {
  await ensureUser();
  const s = await fb.getDoc(ref('handoffs', key));
  if (!s.exists()) return null;
  const batch = fb.writeBatch(db);
  batch.set(ref('devices', user.uid), { memberId: s.data().memberId, handoff: key });
  batch.delete(ref('handoffs', key));
  try { await batch.commit(); } catch (e) { if (denied(e)) return null; throw e; }
  return findMember();
}

/* ---------- 参加する前の画面 ---------- */
const page = (...kids) => app.replaceChildren(h('div', { class: 'page' }, ...kids));

function showInApp() {
  const url = new URL(location.href);
  url.searchParams.set('openExternalBrowser', '1');
  page(
    h('h1', {}, `${env.browser}で開いてください`),
    h('p', {}, `今は${env.line ? 'LINE' : 'ほかのアプリ'}の中の画面です。ここで名前を入れると、次に開いたときに入れ直しになります。`),
    env.line && h('a', { class: 'btn primary go', href: url.href }, `${env.browser}で開く`),
    h('div', { class: 'box stack' },
      h('b', {}, env.line ? 'ボタンで開かないとき' : '開き方'),
      h('ol', { class: 'steps' },
        h('li', {}, '下のボタンでリンクをコピー'),
        h('li', {}, `${env.browser}を開く`),
        h('li', {}, '上か下の、アドレスを入れる場所に貼り付けて開く')),
      h('button', { onclick: () => copy(url.href) }, 'リンクをコピー')));
}
function showRetry() {
  page(h('h1', {}, 'つながりませんでした'),
    h('p', {}, '電波のよいところで、もう一度押してください。名前の入れ直しはいりません。'),
    h('button', { class: 'primary go', onclick: () => { app.replaceChildren(h('p', { class: 'loading' }, '読み込み中…')); boot(); } }, 'もう一度'));
}
function showLanding(notice) {
  const input = h('input', { type: 'text', placeholder: '招待リンクを貼り付け', 'aria-label': '招待リンク', autocomplete: 'off' });
  page(
    h('h1', {}, '招待された人だけが使えます'),
    notice && h('p', { class: 'warn' }, notice),
    h('p', {}, 'LINEなどで届いた「招待リンク」を開いてください。'),
    env.ios && !env.standalone && h('p', { class: 'box' }, 'ホーム画面に追加した人は、ホーム画面のアイコンから開いてください。名前の入れ直しはいりません。'),
    h('form', { class: 'box stack', onsubmit: (e) => {
      e.preventDefault();
      const l = readLink(input.value);
      if (!l.invite && !l.handoff) return toast('招待リンクではないようです');
      setHash(l.invite ? '#i=' + l.invite + (l.by ? '.' + l.by : '') : '#h=' + l.handoff);
      boot();
    } }, h('b', {}, 'ここにリンクを貼り付けてもOK'), input, h('button', {}, '開く')),
    h('button', { onclick: () => googleLogin() }, '管理者の方はこちら'));
}
function showJoin({ invite: code, by }, notice) {
  const input = h('input', { type: 'text', maxlength: 20, placeholder: '例：ニックネーム', 'aria-label': '名前', autocomplete: 'nickname', required: true });
  const btn = h('button', { class: 'primary go' }, '参加する');
  const note = h('p', { class: 'warn', hidden: !notice }, notice || '');
  page(
    h('h1', {}, '名前を入れてください'),
    h('p', {}, 'ニックネームでOKです。仲間の画面に出ます。'),
    note,
    h('form', { class: 'stack', onsubmit: async (e) => {
      e.preventDefault();
      const name = input.value.trim();
      if (!name) return input.focus();
      btn.disabled = true;
      try {
        await ensureUser();
        const batch = fb.writeBatch(db);
        batch.set(ref('devices', user.uid), code ? { memberId: user.uid, code } : { memberId: user.uid });
        batch.set(ref('members', user.uid), { name, joinedAt: fb.serverTimestamp(), ...(code && by && by !== user.uid && { by }) });
        await batch.commit();
        myId = user.uid;
        setHash('');
        start();
        if (env.ios && !env.standalone) openHome(true);
      } catch (err) {
        btn.disabled = false;
        note.hidden = false;
        note.textContent = denied(err)
          ? 'この招待リンクは古いようです。新しいリンクをもらってください。'
          : 'つながりませんでした。電波のよいところで、もう一度押してください。';
      }
    } }, input, btn),
    h('p', { class: 'quiet' }, env.ios && !env.standalone
      ? 'ホーム画面への追加は、名前を入れたあとに案内します。先に追加しないでください。'
      : '次からは、名前を入れずに開けます。'));
  input.focus();
}

/* ---------- 管理者ログイン ---------- */
async function googleLogin(handoff) {
  const provider = new fb.GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' }); // 毎回アカウントを選ばせる
  try {
    user = (await fb.signInWithPopup(auth, provider)).user;
    const email = user.email;
    if (handoff && !(await findMember())) await redeem(handoff);
    const ok = await checkAdmin();
    if (!ok && !(await findMember())) { await fb.signOut(auth); user = null; }
    await boot(ok ? null : `${email} は管理者ではありません。アカウントを選び直してください。`);
    toast(ok ? '管理者として入りました' : `${email} は管理者ではありません`);
  } catch (e) {
    console.error(e);
    if (/popup-closed|cancelled-popup/.test(e?.code)) return;
    toast(env.standalone ? 'ここでは開けません。Safariでアプリを開いてログインしてください' : 'ログインできませんでした。もう一度押してください');
  }
}

/* ---------- データの受信 ---------- */
function start() {
  membersReady = entriesReady = false;
  entries = []; members = new Map();
  month = jstDate().slice(0, 7);
  const fail = (e) => { console.error(e); denied(e) ? boot('今はメンバーに入っていません。') : showRetry(); };
  stops = [
    fb.onSnapshot(fb.collection(db, 'members'), { includeMetadataChanges: true }, (s) => {
      if (s.metadata.fromCache && !membersReady) return;
      members = new Map(s.docs.map((d) => [d.id, d.data({ serverTimestamps: 'estimate' })]));
      if (!s.metadata.fromCache && !members.has(myId)) return boot('今はメンバーに入っていません。');
      membersReady = true; render(); onMembers?.();
    }, fail),
    fb.onSnapshot(fb.query(fb.collection(db, 'entries'), fb.where('date', '>=', month + '-01')), { includeMetadataChanges: true }, (s) => {
      if (s.metadata.fromCache && !entriesReady) return;
      entries = s.docs.map((d) => ({ ...d.data(), pending: d.metadata.hasPendingWrites }));
      entriesReady = true; render();
    }, fail),
    // 招待コード：管理者が新しくすると、開いたままのボタンも新しいリンクに変わる
    fb.onSnapshot(ref('config', 'invite'), { includeMetadataChanges: true }, (s) => {
      if (s.metadata.fromCache && !invite) return;
      invite = s.data()?.code ?? null; onInvite();
    }, (e) => { console.error(e); invite = null; onInvite(); }),
  ];
}
// 招待リンクには、誰の招待かわかるように自分のIDを付ける（名前は入れない）
const inviteLink = () => `${appLink}#i=${invite}.${myId}`;
const inviteHref = () => 'https://line.me/R/share?text=' + encodeURIComponent(inviteText(inviteLink()));
function onInvite() {
  for (const a of document.querySelectorAll('[data-invite]')) { a.hidden = !invite; if (invite) a.href = inviteHref(); }
}
const inviteButton = () => h('a', { class: 'btn primary', target: '_blank', rel: 'noopener', 'data-invite': true, hidden: !invite, href: invite && inviteHref() }, 'LINEで招待する');
const nameOf = (e) => members.get(e.memberId)?.name ?? e.name;
function on(date) {
  const today = jstDate();
  return entries
    // 外した人の、今日以降の分は数えない（消し残しがあっても二重にならない）
    .filter((e) => e.date === date && (date < today || members.has(e.memberId)))
    .sort((a, b) => nameOf(a).localeCompare(nameOf(b), 'ja'));
}

/* ---------- 書き込み ---------- */
async function save(date, patch) {
  const old = entries.find((e) => e.date === date && e.memberId === myId);
  const { maybe = !!old?.maybe, ...rest } = patch;
  try {
    await fb.setDoc(ref('entries', `${date}_${myId}`), {
      date, memberId: myId, name: members.get(myId).name,
      guests: old?.guests ?? 0, memo: old?.memo ?? '', ...rest, ...(maybe && { maybe: true }), updatedAt: fb.serverTimestamp(),
    });
  } catch (e) { console.error(e); toast('保存できませんでした。開き直してください'); }
}
async function cancel(date) {
  try { await fb.deleteDoc(ref('entries', `${date}_${myId}`)); }
  catch (e) { console.error(e); toast('取り消せませんでした。開き直してください'); }
}

/* ---------- メイン画面 ---------- */
// メモの入力中に画面を作り直すと、日本語の変換が途切れるので待つ
let waiting = false;
const typing = () => document.activeElement?.dataset?.memo !== undefined;
document.addEventListener('focusout', () => setTimeout(() => { if (waiting && !typing()) render(); }, 300));

let shownDay = jstDate();
function render() {
  if (!myId || !membersReady || !entriesReady) return;
  if (typing()) { waiting = true; return; }
  waiting = false;
  const today = shownDay = jstDate();
  if (month < today.slice(0, 7)) month = today.slice(0, 7);
  app.replaceChildren(
    h('header', {}, h('h1', {}, 'ゴルフ行ける日'), h('button', { onclick: openMenu }, 'メニュー')),
    h('div', { class: 'stack days' }, dayCard(today, '今日'), dayCard(addDays(today, 1), '明日')),
    calendar(today));
  if (openDate && sheet.open) fillDay();
}
const split = (date) => {
  const list = on(date);
  return { go: list.filter((e) => !e.maybe), may: list.filter((e) => e.maybe), me: list.find((e) => e.memberId === myId) };
};
function dayCard(date, label) {
  // 人数と組数は「行けます」だけで数える。「いけるかも」は下に分けて出す
  const { go, may, me } = split(date), n = total(go);
  const past = date < jstDate(), going = me && !me.maybe, maybe = me?.maybe;
  const people = (list) => h('ul', { class: 'people' }, list.map((e) => h('li', {},
    h('b', {}, nameOf(e) + (e.guests ? ` ＋${e.guests}` : '')),
    !label && h('small', { class: 'score' }, scoreText(members.get(e.memberId))), e.memo && h('span', {}, e.memo))));
  return h('section', { class: 'day' + (going ? ' on' : ''), 'data-date': date },
    h('div', { class: 'top' },
      h('h2', { class: 'when' }, label && h('span', {}, label), h('small', {}, longDate(date))),
      h('div', { class: 'num' }, String(n), h('small', {}, '人'))),
    h('div', { class: 'group' }, groupText(n)),
    go.length > 0 && people(go),
    may.length > 0 && h('div', { class: 'maybes' }, h('p', { class: 'label' }, `△ いけるかも ${total(may)}人（上の人数には入りません）`), people(may)),
    !past && h('div', { class: 'choose' },
      h('button', { class: 'go ' + (going ? 'on' : 'primary'), 'aria-pressed': String(!!going), onclick: () => (going ? cancel(date) : save(date, { maybe: false })) },
        going ? '✓ 行けます（押すと取り消し）' : maybe ? '行けますに変える' : '行けます'),
      h('button', { class: maybe ? 'may on' : 'may', 'aria-pressed': String(!!maybe), onclick: () => (maybe ? cancel(date) : save(date, { maybe: true })) },
        maybe ? '✓ いけるかも（押すと取り消し）' : going ? 'いけるかもに変える' : 'いけるかも')),
    me?.pending && h('p', { class: 'quiet' }, '送信中…'),
    me && !past && mine(date, me));
}
function mine(date, me) {
  const input = h('input', { type: 'text', maxlength: 40, value: me.memo, placeholder: '例：午後だけ', 'aria-label': '一言メモ', 'data-memo': true });
  const saveMemo = () => {
    const memo = input.value.trim();
    const now = entries.find((e) => e.date === date && e.memberId === myId);
    if (now && now.memo !== memo) { save(date, { memo }); toast('メモを保存しました'); }
  };
  input.addEventListener('change', saveMemo);
  return h('div', { class: 'stack' },
    h('div', {}, h('span', { class: 'label' }, '同伴者'),
      h('div', { class: 'chips' }, [0, 1, 2, 3].map((g) =>
        h('button', { 'aria-pressed': String(me.guests === g), onclick: () => save(date, { guests: g }) }, g ? `＋${g}` : 'なし')))),
    h('form', { onsubmit: (e) => { e.preventDefault(); saveMemo(); input.blur(); } },
      h('span', { class: 'label' }, '一言メモ（空欄でもOK）'),
      h('div', { class: 'memo' }, input, h('button', {}, '保存'))));
}
function calendar(today) {
  const first = month + '-01', next = addMonths(month, 1) + '-01', thisMonth = today.slice(0, 7);
  const cells = ['日', '月', '火', '水', '木', '金', '土'].map((w, i) => h('div', { class: 'w' + (i === 0 ? ' sun' : i === 6 ? ' sat' : '') }, w));
  for (let i = 0; i < weekday(first); i++) cells.push(h('div'));
  for (let d = first; d < next; d = addDays(d, 1)) {
    const date = d, { go, may, me } = split(d), n = total(go), m = total(may), w = weekday(d);
    const cls = [n >= 4 ? 'full' : n ? 'some' : '', d === today && 'today', d < today && 'past', me && 'mine', w === 0 && 'sun', w === 6 && 'sat'].filter(Boolean).join(' ');
    cells.push(h('button', { class: cls, 'data-cal': d, 'aria-label': `${longDate(d)} ${n}人${m ? `、いけるかも${m}人` : ''}`, onclick: () => openDay(date) }, h('span', {}, String(+d.slice(8))), n > 0 && h('b', {}, String(n)), m > 0 && h('small', {}, `△${m}`)));
  }
  const move = (n) => () => { month = addMonths(month, n); render(); };
  return h('section', { class: 'cal' },
    h('div', { class: 'calhead' },
      h('button', { 'aria-label': '前の月', disabled: month <= thisMonth, onclick: move(-1) }, '‹'),
      h('h2', {}, `${+month.slice(0, 4)}年${+month.slice(5)}月`),
      h('button', { 'aria-label': '次の月', disabled: month >= addMonths(thisMonth, 11), onclick: move(1) }, '›')),
    h('div', { class: 'grid' }, cells),
    h('p', { class: 'legend' }, '数字は行ける人数（濃い緑は4人以上）。△はいけるかもの人数。', h('i'), ' は自分が入れた日'));
}

/* ---------- 下から出る画面 ---------- */
function openSheet(title, ...kids) {
  sheetBody.replaceChildren(h('div', { class: 'sheethead' }, h('h2', {}, title), h('button', { onclick: () => sheet.close() }, '閉じる')), ...kids.filter(Boolean));
  if (!sheet.open) sheet.showModal();
}
sheet.addEventListener('click', (e) => { if (e.target === sheet) sheet.close(); });
sheet.addEventListener('close', () => {
  openDate = null; onMembers = null;
  document.body.append($('toast'));
  if (myId && location.hash) setHash(''); // 引き継ぎの鍵をURLに残さない
  render();
});
function openDay(date) { openDate = date; onMembers = null; fillDay(); }
function fillDay() {
  const top = sheet.scrollTop;
  openSheet(longDate(openDate), dayCard(openDate));
  sheet.scrollTop = top;
}
function openMenu() {
  openDate = null; onMembers = null;
  openSheet('メニュー',
    inviteButton(),
    h('button', { onclick: openScores }, 'スコア・ランキング'),
    h('button', { onclick: openMembers }, 'メンバー'),
    h('button', { onclick: openProfile }, '自分のプロフィール'),
    !env.standalone ? h('button', { onclick: () => openHome(false) }, 'ホーム画面に追加する') : env.ios && h('button', { onclick: openNewIcon }, 'アイコンを新しくする'),
    admin ? h('button', { onclick: openAdmin }, '管理画面') : h('button', { onclick: openAdminLogin }, '管理者ログイン'));
}
// 全員が見られる一覧。名前だけを出す（紹介者・参加日・「外す」は管理画面だけ）
function openMembers() {
  openDate = null;
  const draw = () => openSheet(`メンバー（${members.size}人）`, h('div', { class: 'box' },
    [...members].sort((a, b) => a[1].name.localeCompare(b[1].name, 'ja')).map(([id, m]) =>
      h('div', { class: 'member' }, h('b', {}, m.name), id === myId && h('span', { class: 'quiet' }, '自分')))));
  draw(); onMembers = draw;
}
function openProfile() {
  onMembers = null;
  const me = members.get(myId);
  const field = (label, props) => { const input = h('input', props); return [h('label', { class: 'field' }, h('span', { class: 'label' }, label), input), input]; };
  const [nameF, name] = field('名前', { type: 'text', maxlength: 20, value: me.name, required: true });
  const [avgF, avg] = field('だいたいの平均スコア（自由に書けます）', { type: 'text', maxlength: 12, value: me.avg, placeholder: '例：92、90台前半' });
  const btn = h('button', { class: 'primary go' }, '保存');
  openSheet('自分のプロフィール', h('form', { class: 'box stack', novalidate: true, onsubmit: async (e) => {
    e.preventDefault();
    const n = name.value.trim(), a = avg.value.trim();
    if (!n) return toast('名前を入れてください');
    btn.disabled = true;
    try {
      await fb.updateDoc(ref('members', myId), { name: n, avg: a || fb.deleteField() });
      toast('保存しました');
    } catch (err) { console.error(err); toast('保存できませんでした。もう一度押してください'); }
    btn.disabled = false;
  } }, nameF, avgF,
    h('p', { class: 'quiet' }, '平均は空欄でもOKです。日付をタップした画面の、名前の横に出ます。ランキングに出ている人は、自動で計算した平均に変わります。'), btn));
}
/* ---------- スコア・ランキング ---------- */
// 過去のスコアは本人だけが読める。仲間に見えるのは、ランキングに出る人の集計（平均・伸び・前回）だけ
async function changeScores(change) {
  const old = (await fb.getDoc(ref('scores', myId))).data();
  const next = { rounds: { ...old?.rounds }, share: old?.share ?? false };
  change(next);
  const s = next.share ? roundStats(next.rounds) : null, none = fb.deleteField();
  const batch = fb.writeBatch(db);
  batch.set(ref('scores', myId), next);
  batch.update(ref('members', myId), s
    ? { rank: { n: s.n, avg: s.avg, ...(s.gain !== undefined && { gain: s.gain }) }, last: s.last, lastDate: s.lastDate }
    : { rank: none, last: none, lastDate: none });
  await batch.commit();
  return next;
}
async function openScores() {
  openDate = null; onMembers = null;
  const title = 'スコア・ランキング', id = myId;
  openSheet(title, h('p', {}, '読み込み中…'));
  let mineNow;
  try { mineNow = (await fb.getDoc(ref('scores', id))).data() ?? { rounds: {}, share: false }; }
  catch (e) { console.error(e); return sheet.open && openSheet(title, h('p', {}, 'つながりませんでした。電波のよいところで、もう一度開いてください。')); }
  if (!sheet.open || myId !== id) return;
  const ranking = h('div', { class: 'stack' }), own = h('div', { class: 'stack' });
  // 続けて押しても取りこぼさないよう、前の保存が終わってから順番に保存する
  let queue = Promise.resolve();
  const change = (fn, msg) => queue = queue.then(async () => {
    try { mineNow = await changeScores(fn); drawOwn(); toast(msg); return true; }
    catch (e) { console.error(e); toast('保存できませんでした。もう一度押してください'); return false; }
  });
  const table = (name, note, list, value, empty) => h('section', { class: 'box rank' }, h('h3', {}, name), h('p', { class: 'quiet' }, note),
    list.length ? h('ol', {}, list.map((x) => h('li', { class: x.id === id && 'me' }, h('span', { class: 'place' + (x.place <= 3 ? ' top3' : '') }, String(x.place)), h('b', {}, x.name), h('span', { class: 'val' }, value(x)))))
      : h('p', { class: 'empty' }, empty));
  const drawRanking = () => {
    const soon = [...members.values()].filter((m) => m.rank && m.rank.n < NEED);
    ranking.replaceChildren(
      table('伸びた人', '最新のスコアが、その前の自分の平均より何打よかったか（直近90日）', gainRanking(members, jstDate()), (x) => `${x.gain}打アップ`, 'まだいません。自分の平均より良いスコアが出ると載ります。'),
      table('アベレージ', '直近5回の平均', avgRanking(members), (x) => String(x.avg), `まだいません。${NEED}回入れた人から載ります。`),
      ...(soon.length ? [h('p', { class: 'quiet' }, 'もうすぐ登場：' + soon.map((m) => `${m.name}（あと${NEED - m.rank.n}回）`).join('、'))] : []));
  };
  const drawOwn = () => {
    const s = roundStats(mineNow.rounds), dates = Object.keys(mineNow.rounds).sort().reverse(), share = mineNow.share;
    own.replaceChildren(
      h('div', { class: 'box stack' },
        h('b', {}, share ? '✓ ランキングに出ています' : 'ランキングには出ていません'),
        h('p', { class: 'quiet' }, share ? '平均・伸び・前回のスコアが仲間に見えます。' : '今は、入れたスコアは自分にしか見えません。出ると、平均・伸び・前回のスコアが仲間に見えます。'),
        h('button', { class: share ? '' : 'primary', onclick: () => change((x) => { x.share = !share; }, share ? 'ランキングから外れました' : 'ランキングに出ました') }, share ? 'ランキングに出るのをやめる' : 'ランキングに出る')),
      h('div', { class: 'box' }, h('b', {}, '自分の記録'), h('p', { class: 'quiet' }, s ? `全部で${s.n}回・直近5回の平均 ${s.avg}（この一覧は自分だけに見えます）` : 'まだありません。'),
        dates.map((d) => h('div', { class: 'member' }, h('span', {}, `${d.slice(0, 4)}/${shortDate(d)}　`, h('b', {}, String(mineNow.rounds[d]))),
          h('button', { class: 'danger', 'aria-label': `${shortDate(d)}のスコアを消す`, onclick: () => confirm(`${shortDate(d)} のスコア ${mineNow.rounds[d]} を消しますか？`) && change((x) => { delete x.rounds[d]; }, '消しました') }, '消す')))));
  };
  const score = h('input', { type: 'text', inputmode: 'numeric', maxlength: 3, placeholder: '例：92' });
  const date = h('input', { type: 'date', max: jstDate(), value: jstDate() });
  openSheet(title,
    h('form', { class: 'box stack', novalidate: true, onsubmit: async (e) => {
      e.preventDefault();
      const v = score.value.trim().replace(/[０-９]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0)), d = date.value;
      if (!/^\d+$/.test(v) || +v < 50 || +v > 200) return toast('18ホールのスコアを、50〜200の数字で入れてください');
      if (!/^20\d\d-\d\d-\d\d$/.test(d) || d > jstDate()) return toast('ラウンドした日は、今日までの日付を入れてください');
      if (mineNow.rounds[d] && !confirm(`${shortDate(d)} は ${mineNow.rounds[d]} が入っています。${+v} に変えますか？`)) return;
      if (await change((x) => { x.rounds[d] = +v; }, 'スコアを入れました')) score.value = '';
    } }, h('b', {}, 'ラウンドのスコアを入れる'),
      h('div', { class: 'two' }, h('label', { class: 'field' }, h('span', { class: 'label' }, 'スコア（18ホール）'), score), h('label', { class: 'field' }, h('span', { class: 'label' }, 'ラウンドした日'), date)),
      h('button', { class: 'primary go' }, 'スコアを入れる')),
    ranking, own);
  drawRanking(); drawOwn(); onMembers = drawRanking;
}
async function openHome(first) {
  openDate = null; onMembers = null;
  if (!env.ios) {
    return openSheet('ホーム画面に追加する', h('ol', { class: 'steps box' },
      h('li', {}, 'Chromeの右上の「︙」を押す'), h('li', {}, '「ホーム画面に追加」か「アプリをインストール」を押す'), h('li', {}, 'できたアイコンから開く')),
      h('p', { class: 'quiet' }, '名前の入れ直しはいりません。'));
  }
  openSheet('ホーム画面に追加する', h('p', {}, '準備中…'));
  let key;
  try { key = await makeHandoff(); } catch (e) { console.error(e); return openSheet('ホーム画面に追加する', h('p', {}, '準備できませんでした。電波のよいところで、メニューからもう一度開いてください。')); }
  if (!sheet.open) return;
  // 今のURLに鍵を付ける → ホーム画面のアイコンがこのURLを覚える
  setHash('#h=' + key);
  openSheet(first ? '参加できました' : 'ホーム画面に追加する',
    h('p', {}, first ? 'ホーム画面に追加すると、次から早く開けます。この案内を閉じずに、上から順にやってください。' : 'この案内を閉じずに、上から順にやってください。'),
    h('ol', { class: 'steps box' },
      h('li', {}, '画面の下か上にある共有ボタン（四角から上向きの矢印）を押す。見つからないときは「…」や「≡」の中'),
      h('li', {}, '「ホーム画面に追加」を押して、「追加」を押す'),
      h('li', {}, '1時間以内に、ホーム画面のアイコンから一度開く')),
    h('p', {}, 'これで名前を入れ直さずに使えます。'),
    h('div', { class: 'box stack' }, h('b', {}, '「ホーム画面に追加」がないとき（Braveなど）'),
      h('p', { class: 'quiet' }, '同じ一覧の下のほうにある「Safariで開く」を押してください。Safariで開けたら、右上のメニューの「ホーム画面に追加する」から、もう一度やってください。')),
    h('div', { class: 'box stack' }, h('b', {}, 'アイコンから開いて「招待された人だけ」と出たら'),
      h('p', { class: 'quiet' }, '下のボタンでコピーして、その画面に貼り付けてください。このリンクは自分専用です。人に送らないでください。'),
      h('button', { onclick: () => copy(base + '#h=' + key) }, '自分専用リンクをコピー')),
    first && h('button', { onclick: () => sheet.close() }, 'あとでやる'));
}
// ホーム画面のアイコンは、追加したときの絵のまま変わらない。同じ人のままSafariに移り、そこから追加し直す
async function openNewIcon() {
  const title = 'アイコンを新しくする';
  openDate = null; onMembers = null;
  openSheet(title, h('p', {}, '準備中…'));
  let key;
  try { key = await makeHandoff(); } catch (e) { console.error(e); return openSheet(title, h('p', {}, '準備できませんでした。電波のよいところで、もう一度開いてください。')); }
  if (!sheet.open) return;
  openSheet(title,
    h('p', {}, '名前の入れ直しはいりません。古いアイコンは、最後まで消さないでください。'),
    h('ol', { class: 'steps box' },
      h('li', {}, '下のボタンで、自分専用リンクをコピーする'),
      h('li', {}, 'Safariを開き、アドレスを入れる場所に貼り付けて開く（1時間以内）'),
      h('li', {}, '「今日」「明日」が出たら、右上のメニューの「ホーム画面に追加する」を押し、案内どおりに追加する'),
      h('li', {}, '新しいアイコンから開き、「今日」「明日」が出たら、古いアイコンを消す')),
    h('button', { class: 'primary go', onclick: () => copy(base + '#h=' + key) }, '自分専用リンクをコピー'),
    h('p', { class: 'quiet' }, 'このリンクを開いた人は、あなたとして入れてしまいます。人に送らないでください。'));
}
async function openAdminLogin() {
  openSheet('管理者ログイン', h('p', {}, '準備中…'));
  let key;
  try { key = await makeHandoff(); } catch { return openSheet('管理者ログイン', h('p', {}, '電波のよいところで、もう一度開いてください。')); }
  openSheet('管理者ログイン', h('p', {}, '管理者のGoogleアカウントを選んでください。仲間の方は、ログインしなくて大丈夫です。'),
    h('button', { class: 'primary go', onclick: () => googleLogin(key) }, 'Googleでログイン'));
}

/* ---------- 管理画面 ---------- */
async function openAdmin() {
  openDate = null;
  openSheet('管理画面', h('p', {}, '読み込み中…'));
  let code;
  try { code = (await fb.getDoc(ref('config', 'invite'))).data()?.code; } catch { return openSheet('管理画面', h('p', {}, 'つながりませんでした。')); }
  const renew = async () => {
    const c = newKey();
    try { await fb.setDoc(ref('config', 'invite'), { code: c }); code = invite = c; onInvite(); draw(); toast('新しい招待リンクにしました'); }
    catch (e) { console.error(e); toast('できませんでした'); }
  };
  const draw = () => {
    const names = [...members.values()].map((m) => m.name);
    openSheet('管理画面',
      h('div', { class: 'box stack' }, h('b', {}, '招待リンク'),
        code ? [
          inviteButton(),
          h('button', { onclick: () => copy(inviteLink()) }, '招待リンクをコピー'),
          h('button', { class: 'danger', onclick: () => confirm('今の招待リンクは使えなくなります。参加ずみの人はそのまま使えます。新しくしますか？') && renew() }, '招待リンクを新しくする'),
        ] : h('button', { class: 'primary', onclick: renew }, '招待リンクを作る')),
      h('div', { class: 'box' }, h('b', {}, `メンバー（${members.size}人）`),
        [...members].sort((a, b) => a[1].name.localeCompare(b[1].name, 'ja') || a[1].joinedAt - b[1].joinedAt).map(([id, m]) =>
          h('div', { class: 'member' },
            h('div', {}, h('b', {}, m.name), h('div', { class: 'quiet' }, m.by && `${members.get(m.by)?.name ?? '外した人'}${members.has(m.by) ? 'さん' : ''}の紹介・`, `${shortDate(jstDate(m.joinedAt.toMillis()))} 参加`, names.filter((x) => x === m.name).length > 1 && '・同じ名前が2つあります。古い方を外してください')),
            id === myId ? h('span', { class: 'quiet' }, '自分') : h('button', { class: 'danger', onclick: async (e) => {
              if (!confirm(`${m.name}さん（${shortDate(jstDate(m.joinedAt.toMillis()))} 参加）を外しますか？\n今日からあとの予定と同伴者、スコアの記録も消えます。`)) return;
              e.target.disabled = true;
              try { await removeMember(id); } catch (err) { console.error(err); e.target.disabled = false; return toast('外せませんでした。もう一度押してください'); }
              draw(); toast(`${m.name}さんを外しました`);
              if (confirm(`${m.name}さんを外しました。\n招待リンクも新しくしますか？\n（前のリンクでは参加できなくなります。参加ずみの人はそのまま使えます）`)) await renew();
            } }, '外す')))));
  };
  draw();
  onMembers = () => draw();
}
async function removeMember(id) {
  const today = jstDate();
  const future = async () => (await fb.getDocs(fb.query(fb.collection(db, 'entries'), fb.where('memberId', '==', id)))).docs.filter((d) => d.data().date >= today);
  // メンバーと予定をまとめて消す（全部消えるか、全部残るか）
  const batch = fb.writeBatch(db);
  (await future()).forEach((d) => batch.delete(d.ref));
  batch.delete(ref('scores', id));
  batch.delete(ref('members', id));
  await batch.commit();
  // 消す直前に書き込まれた分が残っていれば消す
  for (const d of await future()) await fb.deleteDoc(d.ref);
}

/* ---------- はじまり ---------- */
$('offline').textContent = '電波がありません。つながると更新されます';
const net = () => { $('offline').hidden = navigator.onLine; };
addEventListener('online', net); addEventListener('offline', net); net();
const refreshDay = () => { if (shownDay !== jstDate()) render(); }; // 日付が変わったら「今日」を更新
document.addEventListener('visibilitychange', refreshDay); setInterval(refreshDay, 30000);

// Android用の丸いアイコンは manifest が必要。iPhoneに付けると引き継ぎが効かなくなるので付けない
if (!env.ios) document.head.append(h('link', { rel: 'manifest', href: 'manifest.webmanifest' }));

if (env.inApp) showInApp();
else if (!config.projectId) page(h('h1', {}, '準備中です'), h('p', {}, 'Firebaseの接続情報がまだ入っていません。'));
else {
  const { emulator, ...options } = config;
  const fbApp = fb.initializeApp(options);
  auth = fb.getAuth(fbApp); db = fb.getFirestore(fbApp);
  if (emulator) { fb.connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true }); fb.connectFirestoreEmulator(db, '127.0.0.1', 8080); }
  const stop = fb.onAuthStateChanged(auth, (u) => { stop(); user = u; boot(); });
  addEventListener('hashchange', () => { if (!myId) boot(); });
}
