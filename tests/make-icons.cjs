// アイコン画像を作る：node tests/make-icons.cjs <アイコンのフォント> <タブのフォント> [出力先]
// 使ったフォント（どちらも SIL Open Font License）：Dela Gothic One と Noto Sans JP の太さ900
const fs = require('fs'), path = require('path'), { chromium } = require('playwright');
const [font, tabFont, out = 'docs'] = process.argv.slice(2);
// [ファイル名, 大きさ, 文字, 横幅の割合, 全体の高さの割合]
// maskable は Android 用。まんなかの直径80%の円に入れば、丸く切り抜かれても欠けない
const jobs = [180, 192, 512].map((s) => [`icon-golf-ikeru-${s}.png`, s, ['GOLF', '行ける'], 0.84, 0.74])
  .concat([192, 512].map((s) => [`icon-golf-ikeru-maskable-${s}.png`, s, ['GOLF', '行ける'], 0.6, 0.52]))
  .concat([32, 96, 192].map((s) => [`icon-tab-iku-${s}.png`, s, ['行'], 0.9, 0.9]));
(async () => {
  const b = await chromium.launch(), p = await b.newPage();
  const res = await p.evaluate(async ({ data, jobs }) => {
    for (const [n, d] of data.entries()) { const f = new FontFace('I' + n, `url(data:font/ttf;base64,${d})`, { weight: '100 900' }); await f.load(); document.fonts.add(f); }
    const draw = (text) => { // 文字だけを大きく描いて、余白を切り落とす
      const c = new OffscreenCanvas(4200, 1600), x = c.getContext('2d'); x.font = text === '行' ? '900 1000px I1' : '400 1000px I0'; x.fillStyle = '#1F2A5A'; x.textBaseline = 'alphabetic'; x.fillText(text, 100, 1200);
      const d = x.getImageData(0, 0, c.width, c.height).data; let l = 1e9, r = 0, t = 1e9, u = 0;
      for (let j = 0; j < c.height; j++) for (let i = 0; i < c.width; i++) if (d[(j * c.width + i) * 4 + 3] > 127) { l = Math.min(l, i); r = Math.max(r, i + 1); t = Math.min(t, j); u = Math.max(u, j + 1); }
      return { c, l, t, w: r - l, h: u - t };
    };
    return Promise.all(jobs.map(async ([name, s, lines, fw, fh]) => {
      const S = s * 4, big = new OffscreenCanvas(S, S), x = big.getContext('2d'); x.fillStyle = '#FFCF33'; x.fillRect(0, 0, S, S); x.imageSmoothingQuality = 'high';
      const inks = lines.map(draw), W = S * fw;
      let hs, ws;
      if (lines.length === 1) { const k = Math.min(W / inks[0].w, S * fh / inks[0].h); ws = [inks[0].w * k]; hs = [inks[0].h * k]; }
      else { // 2段とも同じ横幅。高さは全体に合わせて少しだけ伸ばす
        const gap = S * fh * 0.08, raw = inks.map((i) => i.h * W / i.w), k = (S * fh - gap) / (raw[0] + raw[1]); hs = raw.map((h) => h * k); ws = [W, W]; hs.gap = gap; hs.k = k; }
      let y = (S - hs.reduce((a, h) => a + h, 0) - (hs.gap || 0)) / 2;
      inks.forEach((i, n) => { x.drawImage(i.c, i.l, i.t, i.w, i.h, (S - ws[n]) / 2, y, ws[n], hs[n]); y += hs[n] + (hs.gap || 0); });
      const o = new OffscreenCanvas(s, s), q = o.getContext('2d', { alpha: false }); q.imageSmoothingQuality = 'high'; q.drawImage(big, 0, 0, s, s);
      const u8 = new Uint8Array(await (await o.convertToBlob({ type: 'image/png' })).arrayBuffer()); let str = ''; for (const v of u8) str += String.fromCharCode(v);
      return [name, btoa(str), hs.k];
    }));
  }, { data: [font, tabFont].map((f) => fs.readFileSync(f).toString('base64')), jobs });
  fs.mkdirSync(out, { recursive: true });
  for (const [name, b64, k] of res) { fs.writeFileSync(path.join(out, name), Buffer.from(b64, 'base64')); console.log(name, k ? '縦の伸ばし ' + k.toFixed(2) : ''); }
  await b.close();
})();
