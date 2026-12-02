# Multiplayer Phase 0 investigation

調査日: 2026-12-02

## 現状

- 実行中のゲームはルートの `index.html` 1ファイルで、HTML、CSS、JavaScriptを内包する静的アプリ。
- Canvas 2Dが背景・キャラクター・障害物を描画し、メニュー、問題、操作、結果はHTML要素を使用する。
- ゲーム状態は `state` オブジェクトで管理され、`requestAnimationFrame` のループが物理・距離・描画を更新する。
- 出題は `question → resolve → judge` の順に進み、ステージ遷移時はトークンとフラグで割り込みを抑止する。
- 既存の2人プレイは同一画面・同一端末用。2レーン、同じ問題、共有HP、どちらかが正解ならチーム正解という方式で、通信機能はない。
- ソロと同一端末2人プレイは同じインラインゲームロジックを共有している。
- GitHub Pagesで `main` の静的ファイルを公開している。リポジトリ内にCloudflare設定はない。
- 調査開始時点ではpackage manager、TypeScript、bundler、unit testの設定はない。

## 境界とリスク

- 現行ゲームへ直接WebSocket/WebRTC処理を追加すると、描画ループ、問題タイマー、ステージ遷移を通信状態と密結合させる危険がある。
- `index.html` の大規模分割はPhase 1の目的ではなく、既存ソロを壊すリスクが高い。
- ホスト権威モデルを導入するには、後続フェーズでゲームから「入力」「確定状態」「スナップショット」を明示的に取り出すadapterが必要。
- GitHub Pagesはシグナリングサーバーを実行できないため、サーバー側だけCloudflare Workerへ分離する必要がある。

## Phase 1の変更方針

- 現行 `index.html` は変更せず、ゲーム非依存の `@kami-nihongo/multiplayer` をTypeScriptで追加する。
- 通信先を `Transport` interfaceへ隠し、WebRTCとテスト用メモリ内通信を交換可能にする。
- プロトコルにはversion、session、sender、sequence、timestampを必須化する。
- Cloudflare Workerは部屋の作成・参加とWebRTCシグナリングだけを担当し、通常のゲームデータはDataChannelで直接送る。
- Durable ObjectはSQLite backendとWebSocket Hibernation APIを使用する。
- TURNは設定せず、Cloudflare STUNのみを初期値にする。接続不能時は明示的に失敗させる。
- 本番ゲームへの接続は後続フェーズとし、Phase 1では独立したsmoke test画面で確認する。

## Phase 1の対象ファイル

- `packages/multiplayer/**`: 共通SDK、プロトコル、状態機械、Transport、WebRTC、時刻同期、tests
- `workers/signaling/**`: Worker、SQLite Durable Object、room API、WebSocket relay
- `examples/multiplayer-smoke/**`: 2ブラウザ接続用の最小UI
- `package.json`, `tsconfig.base.json`, `.gitignore`: workspaceと開発環境
- `docs/multiplayer-local-testing.md`: ローカル確認手順

## 対象外

- `index.html` のネットワーク対戦対応
- 本番デプロイとDNS設定
- TURN server
- matchmaking、login、ranking、永続的な戦績
- 3人以上のroom
