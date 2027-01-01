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
export const lineText = (date, n, going, link) =>
  `${shortDate(date)} ${going ? '行けます' : 'ゴルフ'}（今${n}人、${n ? groupText(n) : 'メンバー募集中'}）\n${link}`;

// 例：（平均90台前半・前回92 1/10）。空欄の項目は出さない
export function scoreText(m) {
  const parts = [m?.avg && `平均${m.avg}`, m?.last && `前回${m.last} ${shortDate(m.lastDate)}`].filter(Boolean);
  return parts.length ? `（${parts.join('・')}）` : '';
}

export function newKey() {
  const b = crypto.getRandomValues(new Uint8Array(18));
  return btoa(String.fromCharCode(...b)).replace(/\+/g, '-').replace(/\//g, '_');
}
// #i=招待コード / #h=引き継ぎの鍵。#より後ろはGitHubのサーバーには送られない
export function readLink(text) {
  const m = /#(i|h)=([A-Za-z0-9_-]{20,64})/.exec(text || '');
  return { invite: m?.[1] === 'i' ? m[2] : null, handoff: m?.[1] === 'h' ? m[2] : null };
}
export function detect(ua, standalone, touch = 0) {
  const ios = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && touch > 1);
  return {
    ios, standalone,
    line: /\bLine\//i.test(ua),
    inApp: /\bLine\/|FBAN|FBAV|Instagram|MicroMessenger/i.test(ua),
    browser: ios ? 'Safari' : 'Chrome',
  };
}
