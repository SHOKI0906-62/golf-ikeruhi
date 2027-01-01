# ゴルフ行ける日
- `docs/` … 公開するファイル（これだけをGitHub Pagesに載せる）
- `rules/firestore.rules` … Firebaseの鍵。`isAdmin()` の目印を管理者メールに置き換えて貼る（置き換えた版は公開しない）
- `tests/` … テスト。`tests/.generated.rules` を作り、firebase-tools 14 のエミュレーター（プロジェクト名 demo-golf）を起動してから、
  `node --test tests/rules.test.mjs tests/logic.test.mjs` と `node tests/e2e.mjs`
- `docs/vendor/firebase.js` … `tests/firebase-entry.js` を esbuild でまとめたもの
