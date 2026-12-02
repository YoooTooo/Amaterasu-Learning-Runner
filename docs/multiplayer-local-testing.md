# Multiplayer Phase 1 local testing

## 構成

Phase 1は次の2プロセスで動作します。

- `localhost:8787`: Cloudflare WorkerのローカルシグナリングAPI
- `localhost:5173`: WebRTC接続確認用のVite画面

本番シグナリングURLは `https://kami-nihongo-signaling.kamixnihongo.workers.dev` です。公開ゲームのOrigin `https://yoootooo.github.io` のみを本番許可リストへ追加しています。

ゲーム本体の `index.html` はRunner adapterを介して接続します。ソロプレイは従来のローカル処理を使い、2人用を選んだ場合だけroom接続を開始します。

## セットアップ

```sh
npm install
npm run typecheck
npm test
npm run build
```

## 2ブラウザ接続確認

ターミナル1:

```sh
npm run dev:signaling
```

ターミナル2:

```sh
npm run dev:smoke
```

1. `http://localhost:5173` を2つのブラウザまたは通常ウィンドウとプライベートウィンドウで開く。
2. 片方で `CREATE ROOM` を押す。
3. 表示された8文字のroom codeをもう片方へ入力して `JOIN ROOM` を押す。
4. 両方に `DataChannel ready` が表示されることを確認する。
5. メッセージを送信し、相手側のログへ表示されることを確認する。

## ランナー本体の確認

ゲーム本体も同じWorkerと組み合わせて確認できます。

```sh
npx vite --host 0.0.0.0 --port 5173
```

1. 2つのブラウザで `http://localhost:5173/` を開く。
2. 両方で `2 PLAYERS` を選び、`START` を押す。
3. 片方でroomを作成し、表示コードをもう片方へ入力する。
4. ホスト側がP1アマテラス、参加側がP2ゾラになることを確認する。
5. どちらの端末にも2レーンと2キャラクターが表示され、ジャンプボタンは各端末1つだけ表示されることを確認する。
6. 同じ問題、共有HP、スコア、距離が表示されることを確認する。

## LAN上のスマートフォンで試す場合

Viteは `0.0.0.0` で待ち受けますが、WorkerのローカルURLと許可originもLAN向けに設定する必要があります。`workers/signaling/wrangler.jsonc` の `ALLOWED_ORIGINS` にPCのLAN URLを一時追加し、smoke画面のSignaling URLもPCのLAN IPに変更してください。

ローカルHTTP上ではブラウザのWebRTC制約が端末ごとに異なります。本番検証ではHTTPSのpreview環境が必要ですが、Phase 1ではデプロイしません。

## API概要

- `POST /v1/rooms`: room作成、host credentialsを返す。
- `POST /v1/rooms/:code/join`: guest参加、guest credentialsを返す。
- `GET /v1/rooms/:code/connect`: WebSocket upgrade後、最初のframeでcredentialsを認証する。
- `GET /health`: process確認。

tokenはURLやlocalStorageに保存せず、JavaScriptメモリからWebSocketの最初のframeで送信します。roomは10分で失効し、2席までです。

## 既知の制限

- TURNなしのため、対称NATや厳しい企業・携帯網ではP2P接続に失敗する場合がある。
- 自動再接続とhost migrationは未実装。
- Phase 1のWorkerはWebRTCのoffer、answer、ICEだけを中継し、ゲーム状態は保持しない。
- 実機間での補間品質、再接続、ホスト移譲は後続改善項目。
