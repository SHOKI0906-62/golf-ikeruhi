#!/bin/bash
# 本物のFirebaseに「招待されていない人」としてアクセスし、はじかれるか確かめる（403が正解）
K=$(grep -oP "apiKey: '\K[^']+" "$(dirname "$0")/../docs/config.js"); P=golf-ikeruhi
ID=https://identitytoolkit.googleapis.com/v1; FS="https://firestore.googleapis.com/v1/projects/$P/databases/(default)/documents"
J='content-type: application/json'
echo "接続情報:"; curl -sm 15 "$ID/projects?key=$K" | head -c 400; echo
T=$(curl -sm 15 -H "$J" -d '{"returnSecureToken":true}' "$ID/accounts:signUp?key=$K"); TOK=$(jq -r '.idToken//empty' <<<"$T"); U=$(jq -r '.localId//empty' <<<"$T")
[ -n "$TOK" ] && echo "匿名ログイン: OK" || echo "匿名ログイン: NG $T"
r(){ local l=$1 w=$2 c m; shift 2; c=$(curl -sm 15 -g -o /tmp/live.out -w '%{http_code}' "$@"); [ "$c" = "$w" ] && m=✓ || m=✗; echo "$m $l → $c (正解 $w)"; [ $m = ✗ ] && head -c 300 /tmp/live.out; }
A="authorization: Bearer $TOK"; DOC='{"fields":{"name":{"stringValue":"test"}}}'
for c in members entries scores devices handoffs config; do r "ログインなし $c 一覧" 403 "$FS/$c"; r "招待なし $c 一覧" 403 -H "$A" "$FS/$c"; done
r "ログインなし 招待コードを読む" 403 "$FS/config/invite"; r "招待なし 招待コードを読む" 403 -H "$A" "$FS/config/invite"
r "招待なし 管理者用の場所を読む" 403 -H "$A" "$FS/config/admin"
for c in members entries scores devices other; do r "ログインなし $c に書く" 403 -X PATCH -H "$J" -d "$DOC" "$FS/$c/livecheck"; r "招待なし $c に書く" 403 -X PATCH -H "$A" -H "$J" -d "$DOC" "$FS/$c/livecheck"; done
r "招待なし 招待コードを書く" 403 -X PATCH -H "$A" -H "$J" -d '{"fields":{"code":{"stringValue":"zzzzzzzzzzzzzzzzzzzzzzzz"}}}' "$FS/config/invite"
echo "作ったルールが入っている証拠（最初のルールなら403、作ったルールなら404=許可されたが中身なし）:"
r "自分の端末情報" 404 -H "$A" "$FS/devices/$U"
[ -n "$TOK" ] && curl -sm 15 -H "$J" -d "{\"idToken\":\"$TOK\"}" "$ID/accounts:delete?key=$K" -o /dev/null -w 'テスト用アカウントの削除: %{http_code}\n'
