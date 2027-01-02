// 画面に関係ない計算だけを集めたもの
export const jstDate = (ms = Date.now()) => new Date(ms + 9 * 3600e3).toISOString().slice(0, 10);
export const addDays = (d, n) => new Date(Date.parse(d + 'T00:00:00Z') + n * 864e5).toISOString().slice(0, 10);
export const addMonths = (m, n) => {
  const [y, mo] = m.split('-').map(Number);
  return new Date(Date.UTC(y, mo - 1 + n, 1)).toISOString().slice(0, 7);
};
export const weekday = (d) => new Date(d + 'T00:00:00Z').getUTCDay();
export const shortDate = (d) => `${+d.slice(5, 7)}/${+d.slice(8)}`;
export const longDate = (d) => `${shortDate(d)}（${'日月火水木金土'[weekday(d)]}）`;
export const total = (list) => list.reduce((s, e) => s + 1 + e.guests, 0);

export function groupText(n) {
  if (!n) return 'まだいません';
  const full = Math.floor(n / 4), rest = n % 4;
  if (!rest) return `ちょうど${full}組`;
  if (!full) return `あと${4 - rest}人で1組`;
  return `${full}組＋${rest}人、あと${4 - rest}人で${full + 1}組目`;
}
// 例：（平均90台前半・前回92 1/10）。空欄の項目は出さない
export function scoreText(m) {
  const parts = [m?.rank ? `平均${m.rank.avg}` : m?.avg && `平均${m.avg}`, m?.last && `前回${m.last} ${shortDate(m.lastDate)}`].filter(Boolean);
  return parts.length ? `（${parts.join('・')}）` : '';
}

// スコアの集計。rounds は { 日付: スコア }
const mean = (a) => Math.round(a.reduce((s, x) => s + x, 0) / a.length * 10) / 10;
export const NEED = 3; // ランキングに載るのに必要な回数
export function roundStats(rounds) {
  const dates = Object.keys(rounds).sort(), all = dates.map((d) => rounds[d]), n = all.length;
  if (!n) return null;
  const last = all[n - 1], s = { n, avg: mean(all.slice(-5)), last, lastDate: dates[n - 1] };
  // 伸び：最新のスコアが、その前（最大5回）の平均より何打よかったか
  if (n >= NEED) s.gain = Math.round((mean(all.slice(-6, -1)) - last) * 10) / 10;
  return s;
}
// 同じ値は同じ順位
const place = (list, key) => list.map((x) => ({ ...x, place: 1 + list.filter((y) => key(y) < key(x)).length }));
const ranked = (members) => [...members].filter(([, m]) => m.rank?.n >= NEED).map(([id, m]) => ({ id, name: m.name, lastDate: m.lastDate, ...m.rank }));
const byName = (a, b) => a.name.localeCompare(b.name, 'ja');
export const avgRanking = (members) => place(ranked(members).sort((a, b) => a.avg - b.avg || byName(a, b)), (x) => x.avg);
// 伸びた人だけを載せる。古い記録で居座らないよう、直近90日だけ
export const gainRanking = (members, today) => place(ranked(members).filter((m) => m.gain > 0 && m.lastDate >= addDays(today, -90)).sort((a, b) => b.gain - a.gain || byName(a, b)), (x) => -x.gain);

export function newKey() {
  const b = crypto.getRandomValues(new Uint8Array(18));
  return btoa(String.fromCharCode(...b)).replace(/\+/g, '-').replace(/\//g, '_');
}
// #i=招待コード.招待した人のID / #h=引き継ぎの鍵。#より後ろはGitHubのサーバーには送られない
export function readLink(text) {
  const m = /#(i|h)=([A-Za-z0-9_-]{20,64})(?:\.([A-Za-z0-9]{1,128}))?/.exec(text || '');
  return { by: m?.[1] === 'i' && m[3] || null, invite: m?.[1] === 'i' ? m[2] : null, handoff: m?.[1] === 'h' ? m[2] : null };
}
export const inviteText = (link) => `ゴルフ行ける日の招待リンクです。開いて名前（ニックネームOK）を入れてください。\n${link}\n仲間内のアプリなので、一緒に回りたい人だけに送ってください。`;
export function detect(ua, standalone, touch = 0) {
  const ios = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && touch > 1);
  return {
    ios, standalone,
    line: /\bLine\//i.test(ua),
    inApp: /\bLine\/|FBAN|FBAV|Instagram|MicroMessenger/i.test(ua),
    browser: ios ? 'Safari' : 'Chrome',
  };
}
