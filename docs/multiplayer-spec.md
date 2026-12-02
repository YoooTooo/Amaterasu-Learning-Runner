# Kami × Nihongo 共通マルチプレイ基盤 仕様書 v0.1

- 作成日：2026-12-02
- 対象：Codex / 開発者
- 状態：実装前の設計案。既存リポジトリの実態を確認してから適用する。
- 目的：別々のスマートフォン・PCのブラウザを使った、招待制の2人プレイを複数ゲームで共通化する。

## 1. 開発方針

### 1.1 必須要件

- 天照ランナー（Amaterasu Runner）、呪いホームラン（仮称）、文法決闘（刹那の見切り風・仮称）で同じ通信基盤を利用する。
- 片方の端末をホスト、もう片方をゲストとする。ホストがゲーム状態と進行の権威（authority）を持つ。
- ルーム作成・招待・参加・接続・切断処理は共通ライブラリにする。
- WebRTC DataChannel をゲーム中の通信に使用する。Cloudflare Workers + SQLite-backed Durable Objects を接続仲介に使用する。
- 会員登録、ランダムマッチング、専用の常時稼働ゲームサーバーは不要とする。
- Workers Free プランを前提とし、マルチプレイ基盤の追加固定費と従量課金を発生させない運用を優先する。
- 既存のソロプレイ、ゲーム素材、ゲームルールを壊さない。接続障害時もソロモードは利用できる。
- モバイル Chrome / Safari とデスクトップ Chrome / Safari / Firefox を想定する。実機確認は必須。

### 1.2 初版で採用しない機能

- 3人以上、公開ルーム一覧、ランキング、アカウント、チャット、音声・映像通話。
- ホスト移行、試合中の完全な再接続・復元、サーバーによる不正検知、競技レベルの公平性保証。
- TURNによる中継、WebSocketを用いたゲームデータの代替中継、自動有料プラン切替。いずれも別途承認後に検討する。
- 新規ゲームの全実装や既存ゲームの大規模リファクタリングは、この基盤の最初のPRには含めない。

## 2. アーキテクチャ

```mermaid
flowchart TD
    R[天照ランナー] --> M[共通 Multiplayer SDK / TypeScript]
    H[呪いホームラン] --> M
    B[文法決闘] --> M
    M --> P[WebRTC Transport]
    M --> S[Signaling Client]
    S --> W[Cloudflare Worker / HTTPS・WSS]
    W --> D[SQLite Durable Object / 1ルーム1オブジェクト]
    P --> G[相手端末の Multiplayer SDK]
    P -. ICE候補取得 .-> ST[Cloudflare STUN]
```

| コンポーネント | 責務 |
| --- | --- |
| GameAdapter | ゲーム固有の入力、状態、描画、ルール、終了処理 |
| MultiplayerSession | ロビー、役割、準備状態、時刻同期、通信状態、イベント購読、終了 |
| WebRTCTransport | PeerConnection、DataChannel、ICE、送受信、バックプレッシャー、切断 |
| SignalingClient | ルームAPI、WSS、SDP・ICE交換、仲介終了 |
| Cloudflare Worker | APIルーティング、Origin・入力検証、レート制限、DOへの転送 |
| Room Durable Object | 2名の席の排他確保、一時的な認証情報、接続仲介、有効期限・清掃 |

Cloudflare側はゲームの問題、得点、HP、物理演算を管理しない。接続後のゲームデータはDataChannelのみで送る。ゲーム素材と問題データは既存の配信経路を使い、大きな画像・音声をDataChannelで送らない。

## 3. UX・ルーム仕様

### 3.1 共通フロー

1. ゲームのメニューから `PLAY WITH A FRIEND` を選択。
2. `CREATE ROOM` または `JOIN ROOM` を選択。
3. ホスト端末でルームコード、招待URL、招待URLのQRコード（任意UI）を表示する。
4. ゲストはコード入力または招待URLを開く。通常のHTTPSページ上で接続する。
5. 両端末でWebRTC接続を確立し、ゲーム・コンテンツのバージョンを検証する。
6. ロビーでゲーム設定と相手の接続状態を確認し、両者が `READY` を選択する。
7. ホストが開始時刻を指定し、両端末でカウントダウン後に開始する。
8. 終了時に結果を表示する。`REMATCH` は双方同意の上、同じDataChannel上で新しいmatchIdを発行する。`LEAVE` で解散する。

### 3.2 ルームの初期値（変更可能な設計値）

| 項目 | 初期値 |
| --- | --- |
| 参加人数 | 2名固定 |
| コード | 暗号学的乱数による8文字の英数字（紛らわしい文字は除外） |
| 招待URL | 既存のゲームURLに `room` を付与。ホスト認証情報は含めない |
| 未接続ルーム有効期限 | 作成から10分 |
| 接続確立タイムアウト | 双方参加後30秒、失敗時は明示的に再試行または作り直し |
| 仲介終了 | 双方のDataChannel接続確認後、WebSocketを閉じルームを廃棄（以後は再参加不可） |
| 対戦モード | 友達招待のみ |
| 表示言語 | 既存のi18nを使用。初版の新規UI文字列は英語を用意し、日本語も可能なら追加 |

コードは大文字化して正規化。QRはURL共有用であり、SDPを直接格納する方式ではない。コードは短い招待用識別子であり、本人確認を保証するものではない。知らない人と共有しない旨を表示する。

ルーム状態（サーバー）：`WAITING → NEGOTIATING → COMPLETE / EXPIRED / CLOSED`。
クライアント状態：`IDLE → CREATING/JOINING → WAITING → CONNECTING → LOBBY → COUNTDOWN → PLAYING → RESULT → LOBBY/CLOSED`。異常時は `ERROR` または `DISCONNECTED`。

## 4. Cloudflare シグナリング仕様

### 4.1 HTTP / WebSocket API（提案）

Base URL: `/v1`。ゲームIDは `amaterasu-runner` / `cursed-home-run` / `grammar-battle`。モード・プロトコルバージョンは許可リストで検証する。

| Method / Path | 入力 | 出力・処理 |
| --- | --- | --- |
| POST `/v1/rooms` | gameId, mode, protocolVersion | roomCode, role=host, sessionToken, expiresAt |
| POST `/v1/rooms/:code/join` | gameId, mode, protocolVersion | role=guest, sessionToken, expiresAt |
| GET `/v1/rooms/:code/ws` (Upgrade) | Upgrade, 許可Origin | WSS接続。最初のメッセージで認証 |

- HTTPはJSON、`Cache-Control: no-store`。トークンは暗号学的乱数128bit以上、メモリ上で管理しログ・URL・localStorageに出さない。
- ルームコードから `idFromName` でDOを特定。作成時は既存の有効ルームを原子的に確認し、衝突時のみコード生成をやり直す（上限付き）。
- DO内で席の確保を原子的に行い、3人目・異なるゲーム/モード/プロトコルを拒否する。
- WSSの最初のフレームは `AUTH {token}`、5秒以内（厳密な強制切断が必要なら期限管理を実装）。認証までは他メッセージを転送しない。役割をサーバーで確定する。認証済み席への重複ソケットは拒否する。
- HTTPステータス例：400 不正入力、404 無効コード、409 満員/バージョン不一致、410 期限切れ、429 レート制限、503 サービス制限/一時障害。
- DOはWebSocket Hibernation API（`ctx.acceptWebSocket`）を使用する。ソケットの役割等はattachmentに保存し、休止後も復元可能とする。ルーム情報は必要最小限だけ永続化する。シグナリング内容自体は永続化しない。
- DO alarmで有効期限に接続を閉じ、ルームデータを削除する。正常完了時も清掃する。再利用されたコードは別セッションとして扱う。
- シグナリング中に切断した場合はルームを失敗扱いとし、初版では新規作成を促す。

### 4.2 シグナリングメッセージ

| type | direction | payload |
| --- | --- | --- |
| AUTH / AUTH_OK | Client → Server / Server → Client | token / role |
| PEER_READY | Server → Both | 両者の認証完了（接続開始許可） |
| OFFER | Host → Guest | SDP offer |
| ANSWER | Guest → Host | SDP answer |
| ICE_CANDIDATE | Both | RTCIceCandidateInit または null（候補終了） |
| RTC_READY | Both → Server | DataChannelがopenになった旨 |
| SIGNALING_DONE | Server → Both | 双方RTC_READY済み、仲介を閉じる |
| PEER_LEFT / ERROR | Server → Client | code, retryable |

認証完了前の送信は禁止。ホストのみofferを作成し、ゲストはanswerを返す。remoteDescription設定前に到着したICE候補は一時キューへ入れ、設定後に順次追加する。仲介WebSocketを閉じる前に、双方のDataChannel接続を確認する。通常の仲介終了をゲーム切断として処理しない。

## 5. WebRTC接続仕様

- `RTCPeerConnection({ iceServers: [{ urls: 'stun:stun.cloudflare.com:3478' }] })` を初期設定とする。音声・映像トラックは作らない。
- STUNは直接接続候補の取得に使う。ホスト候補による同一LAN内接続も許容する。TURNはデフォルトで設定しない。
- 直接接続が成立しないNAT、モバイル網、ゲストWi-Fi、企業・学校ネットワーク等では接続できないことがある。Wi-Fi変更やソロモードを案内する。テザリングは動作保証しない。
- ホストが以下のDataChannelを作成し、ゲストは `ondatachannel` で受け取る。未知のlabelは拒否する。

| label | 設定 | 用途 |
| --- | --- | --- |
| `control` | ordered=true、標準の再送 | 出題、回答、確定状態、進行、準備、終了、ping/pong |
| `state` | ordered=false、maxRetransmits=0 | 頻繁な位置・速度スナップショット（必要なゲームのみ） |

- `control` を必須とし、`state` はゲームアダプターが要求した時だけ作成。必要な全チャンネルがopenになってからRTC_READYを送る。
- 小さなJSONを基本とする。1メッセージ16KiB以下（UTF-8バイト数、SDP用は別途64KiBまで）、合意したSCTP上限を超えない。ゲームデータの配信は原則イベント単位。
- `bufferedAmount` を監視。stateのキューが64KiBを超えたら新しいスナップショットの送信をスキップする。controlが256KiBを超えて解消しない場合は通信異常として試合を中断する（必須イベントを黙って捨てない）。
- `connectionState` / `iceConnectionState` / channel close/error を監視。短い `disconnected` は最大5秒待つが、回復しなければ終了。`failed/closed` は終了。初版では仲介終了後のICE restart・ホスト移行は行わない。
- アプリレベルのheartbeatは2秒ごと、10秒応答なしで異常を検出する（数値は暫定）。端末がバックグラウンドになりタイマーが抑制される場合は中断を許容し、復帰時に勝手に進行しない。`pagehide`・`visibilitychange` を扱う。
- `close()` は多重実行に安全とし、タイマー、イベント、チャンネル、PeerConnection、WSSを解放する。

## 6. 共通ゲーム通信プロトコル

### 6.1 メッセージ形式（TypeScript概念例）

```ts
type GameId = 'amaterasu-runner' | 'cursed-home-run' | 'grammar-battle';
type Role = 'host' | 'guest';

type Envelope<T extends string, P> = {
  v: 1;
  gameId: GameId;
  sessionId: string;
  matchId: string | null; // ロビー/ハンドシェイク時はnull
  seq: number;           // 送信者・チャンネルごとの単調増加番号
  type: T;
  payload: P;
};

type AnswerPayload = {
  questionId: string;
  roundId: string;
  choiceId: string;
  elapsedMs: number; // 参考値。信用して勝敗を確定しない
};
```

- 実装ではdiscriminated unionとランタイムスキーマ検証を使う。未知version、gameId、sessionId、matchId、type、サイズ超過、NaN相当、不正な範囲などを拒否する。
- ホストがランダムsessionIdを生成しHELLOで共有する。初回HELLOのみ未確定IDを受け付ける特例を定義する。各試合のmatchIdはホストが発行する。
- 受信イベントのプレイヤー識別は接続済みroleに紐付ける。送信者が申告したplayerIdで権限を決めない。
- `seq` とラウンド/イベントIDで重複を排除する。stateは古いtickを無視する。過去試合の遅延イベントは破棄する。
- ホストがゲストに許可するのは入力、回答、準備、ping/pong、再戦同意、退出など。スコア・勝利・攻撃結果の確定イベントはホストのみ。

### 6.2 共通イベント

| type | 発信 | 概要 |
| --- | --- | --- |
| HELLO / HELLO_ACK | Host / Guest | protocolVersion, gameBuildId, contentVersion, gameId, mode, sessionId を照合 |
| LOBBY_CONFIG | Host | 難易度、キャラクター、モード設定。変更で両READYを解除 |
| READY | Both | configRevisionに紐づく準備状態 |
| PING / PONG | Both | RTTと時刻差推定 |
| MATCH_START | Host | matchId, seed, startAtHostMs, 設定 |
| INPUT / ANSWER | Guest | プレイヤー入力・回答の要求（Host自身はローカル入力を同じ判定経路へ） |
| QUESTION | Host | questionId, roundId, 表示情報、開始時刻、締切 |
| ROUND_RESULT / GAME_EVENT | Host | 確定結果、ダメージ、ブースト、進化等（ゲーム固有payload） |
| STATE_SNAPSHOT | Host | tick、状態、残り時間等。高頻度の場合state、重要な状態遷移はcontrol |
| MATCH_END | Host | 結果・終了理由 |
| REMATCH_REQUEST / REMATCH_READY | Both | 双方の再戦同意を管理 |
| LEAVE / ERROR | Both | 終了・異常通知 |

通信層は正解判定やスコア計算を持たず、ゲーム固有イベントをアダプターに渡す。

### 6.3 時刻同期・公平性

- `performance.now()` を単調時計として使用する。ホストの時計を基準に、PING/PONGの送受信時刻からRTTとオフセットを推定する。開始前に複数回測定し、低RTTのサンプルを利用する。端末間でperformance.now()の値を直接比較しない。
- `MATCH_START` や `QUESTION` は表示予定時刻より十分前（初期値1秒以上、必要に応じてRTTに応じ増加）に通知する。開始時刻に間に合わない場合は再同期するか無効ラウンドにする。早すぎる入力は無効。
- 文法決闘の勝敗は、ホスト側で正解・受付期間・ラウンドを検証し、ホストの受信時刻（ホスト自身の入力はそのローカル受付時刻）を基準に確定する。ゲストの自己申告時刻は勝敗の決定に使わない。
- 近接判定の初期案：最初の正解から50msの判定窓を設け、窓内に双方の有効正解があれば引き分け・再出題とする。RTTが大きい場合は遅延警告（例：150ms以上）を出す。閾値は実測で調整する。
- ホスト有利、先読み、改造クライアントによる不正を完全には防げない。カジュアル対戦限定。競技用途にはサーバー権威方式を別途設計する。

## 7. ゲーム別アダプター仕様

ここでは通信仕様の実装に必要なゲーム側の境界を定義する。既存のルール・画面・素材は優先し、未確定の数値やモードは実装前に確認する。

### 7.1 文法決闘（最初の実装対象）

- モード `versus`。2人に同じ日本語問題を出し、先に正解した側が攻撃する。
- ホストが出題、受付、正誤、攻撃者、HP、勝敗を管理する。既存の問題エンジンを可能な限り再利用する。
- ラウンド状態：`WAITING → QUESTION_ACTIVE → RESOLVING → ANIMATING → NEXT_ROUND/FINISHED`。
- 出題前に問題をプリロードし、予定時刻に表示する。正答データを通信で不要に送らない（ただしクライアントに同梱された教材の秘匿は保証しない）。
- 回答は各ラウンド1人1回を初期案とする。両者不正解/タイムアウト/引き分け時はダメージなしで次問。既存仕様があればそちらを優先する。
- 確定イベント `battle.roundResult` にwinnerRole（null可）、双方の結果、攻撃種別、確定HP、正答表示情報を含める。
- アニメーション・SEは各端末で再生し、二重適用しない。位置同期は不要。HP初期値・攻撃倍率・制限時間は既存仕様または設定値とする。

### 7.2 呪いホームラン（第二段階）

- ソロ構想：60秒間の問題回答で初速/パワーを蓄積 → 呪われた先生を発射 → 地上のキャラと接触してボーナス問題 → 正解で再加速 → 呪いゲージの消費または停止で終了。
- 2人モードは未確定のため、初期案は `distance-versus`（飛距離競争）。交互プレイではなく、同時開始・同一難易度・共通seedで各自のコースを進行する。互いの問題回答で相手を妨害しない。
- ホストが共通の開始時刻、seed、コンテンツバージョン、結果受付・最終勝敗を管理する。初版の各自の飛行物理・接触・回答・記録は各端末で計算し、ホストは報告を集約する（信頼ベースであり、厳格なホスト権威型の物理ではない）。
- 問題出現順、キャラ配置は可能な範囲で同じルール・seedにする。接触の違いで出題数が異なることは仕様として許容する。固定ステップとseed付き乱数を使用し、Math.random依存を避ける。
- 送信例：`homerun.progress`（distance, speed, curseRemaining, phase）、`homerun.finished`（distance, correctCount, boostCount, finishReason）。相手の画面を完全再現しない場合、座標同期は不要。
- 最終的に双方が終了したら距離で勝敗を確定。片方の終了後も他方は継続する。中断・切断は記録上の通常敗北と区別する。
- 無限継続対策：呪いゲージに正解ブーストごとの最低消費量を設け、ゼロで追加ブーストを無効化する。物理演算の自然減速と、必要に応じた安全上限を設ける。閾値はゲーム仕様書で決定し、今回の共通ライブラリで固定しない。
- 将来の協力プレイや厳密なホスト側再計算は別フェーズとする。

### 7.3 天照ランナー（第三段階）

- 2人モードの初期案は `coop`（協力）。同一コース・共通進行・共有ハートを想定するが、共有ハートや協力コンボの詳細は未確定であり、既存ソロ仕様と分けて確認する。
- ホストがコースseed、ステージ進行、障害物、出題、入力受付、衝突、ハート、コンボ、進化、終了を管理する。ゲストはジャンプ入力を送信し、確定状態を描画する。
- `runner.input`（actionId, action, targetTick）、`runner.event`（collision, correct, combo, evolution, stageChanged等）、`runner.snapshot`（tick, distance, players, sharedHearts等）を定義する。
- 固定タイムステップで物理を進める（初期候補60Hz）、描画とは分離する。状態送信は初期10Hz、実測で調整。ゲストはスナップショットを補間し、必要に応じて入力予測・補正を追加する。ローカルの勝手な衝突判定で確定ハートを更新しない。
- 出題音声・画像は開始前にロード。音声の再生位置は予定時刻に合わせるが、モバイルブラウザの音声自動再生制限に注意する。
- 既存ゲームのジャンプ/不ジャンプ判定、コンボ、進化、ステージは維持する。ネットワーク接続遅延を考慮した当たり判定や出題スケジュールは別途実機検証する。

## 8. 共通SDKの公開インターフェース（案）

```ts
interface MultiplayerSession {
  readonly role: Role | null;
  readonly state: ConnectionState;
  createRoom(config: RoomConfig): Promise<RoomInvite>;
  joinRoom(code: string, config: RoomConfig): Promise<void>;
  setReady(ready: boolean): void;
  sendInput(input: GameInput): void;
  publishEvent(event: HostGameEvent): void; // host only
  publishSnapshot(snapshot: GameSnapshot): void; // host only
  onEvent(listener: (event: SessionEvent) => void): () => void;
  requestRematch(): void;
  close(): void;
}
```

上記はAPI形状の例。`ConnectionState` 等は実装時に型定義する。ゲーム側はSDKまたはGameAdapter経由で通信し、Vueコンポーネントから直接PeerConnectionを操作しない。既存のフレームワークを尊重し、純粋TypeScriptの通信層とVue用composable等のUI連携を分離する。テスト用にin-memory transportを注入できる設計にする。

## 9. ディレクトリ構成案

```text
<existing-repository-or-workspace>/
  packages/
    multiplayer/
      src/
        protocol/       # 型、ランタイム検証
        transport/      # WebRTC、テスト用transport
        signaling/      # HTTP/WSS client
        session/        # host/guest、状態遷移、時刻同期
        index.ts
      tests/
  workers/
    signaling/
      src/
        index.ts
        room.ts         # SQLite Durable Object
      wrangler.jsonc
      tests/
  games/                # 既存配置を優先。強制移動しない
    grammar-battle/
    cursed-home-run/
    amaterasu-runner/
  docs/
    multiplayer-spec.md
```

モノレポ化は必須ではない。別リポジトリなら共通SDKをprivate package等で再利用できるようにする。既存package manager・test runner・lint設定を優先する。既存アプリを勝手に別フレームワークへ変更しない。

Workersの新規DOは `new_sqlite_classes` でmigrationを登録する。既存のWrangler設定・binding・migrationを上書きしない。`compatibility_date` は既存方針または検証した日付を使う。環境変数・secretはサンプル設定のみコミットし、本番の値をコミットしない。

## 10. セキュリティ・プライバシー

- HTTPS/WSSのみ（ローカル開発例外あり）。許可Originを設定し、HTTP CORSとWebSocketのOriginを検証する。Originだけを認証に使わない。
- WSS認証、短命トークン、役割検証、DOによる2名の排他制御。コード総当たり・ルーム作成連打・メッセージ洪水を制限する。
- 制限初期案：IP単位でcreate 5回/分、join失敗10回/分、未認証接続数と認証待ち時間に上限、1ルームあたりシグナリングメッセージ120件/分/端末（実機のICE候補数で調整）。学校等の共有IPを考慮し設定可能とする。
- レート制限は利用可能なCloudflare機能またはDOで実装し、選定した機能の無料枠も確認する。分散Workerのメモリ内カウンタだけでグローバルな上限を保証したとみなさない。
- SDP、ICE候補、接続トークン、IP、回答内容をアプリの永続ログに残さない。Cloudflare側のログ設定・保存範囲も確認する。個人情報・メール・マイク・カメラを要求しない。
- WebRTCのDataChannelはDTLSで暗号化されるが、P2P接続先にIP情報が見える可能性がある。友達招待のみとし、プライバシー説明に記載する。
- 相手のデータは信頼しない。サイズ・型・範囲・頻度・状態遷移を検証する。HTMLとして直接描画しない。

## 11. 無料運用と制約

2026-12-02確認の公式料金。利用時に再確認すること。以下は各製品の使用量をそれぞれ集計する必要があり、同一アカウントの他プロジェクトも枠を消費し得る。

| サービス | Free枠 / 方針 |
| --- | --- |
| WebRTC API | 利用料なし |
| Workers | 100,000リクエスト/日、CPU 10ms/呼び出し |
| SQLite Durable Objects | 100,000課金換算リクエスト/日、13,000 GB-s/日 |
| DOストレージ | 読取500万行/日、書込10万行/日、保存総量5GB |
| Cloudflare STUN | 無料・無制限 |
| Cloudflare TURN | 初版無効。将来有効化する場合、Realtime共通1,000GB無料枠と超過$0.05/GBの条件を再確認 |

DOの受信WebSocketメッセージは課金換算20:1、接続時はリクエストとして計上。Hibernation APIを使用する。無料枠超過時は該当操作が失敗し得るため、エラー表示・ソロへの導線を設ける。Workers/DOの日次枠はUTC 0時基準。無料枠はサービス保証ではなく変更され得る。

- `TURN_ENABLED=false` を既定とし、MVPでTURN資格情報生成・中継を行わない。TURNのハードな費用上限を保証できない限り、無料厳守モードで有効化しない。
- 有料プランへ変更しない。既存アカウントがPaidの場合は課金条件を先に確認し、必要なら別Freeアカウントを検討する（勝手に変更しない）。
- シグナリング完了後にWSSを閉じる。ルームの期限切れ・正常終了・失敗時に保存情報を削除する。
- ダッシュボードでWorkerリクエスト、DOリクエスト・duration・行書込・エラー率を確認。接続成功率の計測は最小限の匿名集計とし、追加コストを確認してから導入する。
- リクエスト数だけの試算：1接続あたりWorker 10回と仮定した場合、1,000組/日は10,000回。実際はAPI・WSSの実測とDOの別枠（特にduration・書込）、他サービスの利用量で上限が変わる。同時接続可能数や1万組/日を保証するものではない。
- 既存のゲーム配信、R2、ドメイン、ユーザー側の通信料金等は別。この仕様での0円は追加のマルチプレイ基盤についての目標である。

## 12. 実装順序・Codexへの作業指示

### Phase 0: 現状調査

- README、AGENTS.md、package.json、既存ゲームのディレクトリ、Cloudflare設定、ゲームループ、問題データ、スコア管理、既存テストを確認する。
- 本仕様との対応表と変更対象ファイル、既存機能への影響、未確定点を提示する。
- 既存テストを実行し、実装前の失敗を記録する。

### Phase 1: 共通SDK + シグナリング

- 共通プロトコル・状態機械・テスト用transportを作成。
- Worker / SQLite DOのルーム・認証・TTL・WSS中継を実装。
- WebRTC DataChannel、ICE交換、時刻同期、切断・cleanupを実装。
- ローカルの接続確認用ミニ画面（ルーム作成/参加、ping、メッセージ送受信）を作る。まずここまでを独立したPRにできる状態にする。

### Phase 2: 文法決闘

- 既存ゲームにGameAdapterを追加し、ホスト権威型の早押しバトルを実装。
- CPU・ソロ等が既に存在する場合は維持。既存ゲームが未実装なら最小のモックを用いて通信テストし、ゲーム本体は別PRとする。

### Phase 3: 呪いホームラン

- 共通SDKを再利用して飛距離競争を実装する（モード承認後）。

### Phase 4: 天照ランナー

- 共通SDKのstate channelを用いて協力プレイを実装する（ルール承認後）。
- 位置・障害物・出題同期とモバイル端末での挙動を重点検証する。

## 13. テスト・受入基準

| ID | 検証内容 | 合格条件 |
| --- | --- | --- |
| T01 | ルーム作成/参加 | 2台がコード/招待URLで接続し、役割が一意になる |
| T02 | 同時参加・満員 | ゲスト枠を複数人が同時要求しても1人のみ参加 |
| T03 | 不正トークン・Origin・異なるゲーム/版 | 拒否され、他ルームへ転送されない |
| T04 | ICEがSDPより先に到着 | キュー処理され接続できる |
| T05 | DO休止・期限切れ | 状態復元、期限切れ拒否、正常清掃が機能する |
| T06 | P2P接続後の仲介終了 | WSSを閉じてもDataChannelで通信・再戦可能 |
| T07 | 接続不能（TURNなし） | 期限内に案内が表示され、無限リトライ/有料中継なし |
| T08 | READY・開始同期 | 両者同意前に開始せず、変更後は再READYが必要 |
| T09 | 早押し・不正解・連打・同時正解 | 二重ダメージなし。ホストが一意に確定し、双方のHPが一致 |
| T10 | 古いmatch/round・不正メッセージ | 無視または安全に拒否。ゲーム状態が破壊されない |
| T11 | 切断・画面ロック・バックグラウンド | 中断/退出が表示され、リソースが解放される |
| T12 | 再戦 | 新matchIdで状態初期化、古いイベント無効 |
| T13 | ソロ回帰 | 従来のソロ機能が通信なしで動く |
| T14 | 無料枠・設定 | Free用SQLite構成、TURN無効、利用量計測、503等の処理 |
| T15 | ホームラン（Phase 3） | 双方終了時に同じ確定順位、無限ブーストなし |
| T16 | ランナー（Phase 4） | 状態欠落・順序逆転後もホストの確定状態へ追随 |

実機マトリクス：Android Chrome ↔ iPhone Safari、Android ↔ Android、iPhone ↔ iPhone、PC ↔ スマホ。同じWi-Fi、別Wi-Fi、4G/5G、テザリングで試す。すべてのネットワークでの成功はMVP要件ではない。失敗時の案内と原因分類は必須。ネットワーク遅延・ジッター・パケットロスの疑似環境でも試す。

## 14. 未確定事項 / 変更承認が必要な事項

- 既存リポジトリの構造、フレームワーク、問題データ形式、Cloudflare契約状況、現在のテスト状況は未確認。
- 呪いホームランの2人モード（飛距離競争）、天照ランナーの共有ハート・協力コンボは提案段階。実装前に承認を得る。
- ルームコード長、TTL、通信周期、タイムアウト、レート制限、公平性閾値は初期設計値。実測に応じて調整する。
- TURNを使わないため遠隔地・一部モバイル回線・学校等の制限ネットワークで接続不能となる可能性がある。接続率が不足する場合は、TURN導入または共通WebSocket transport（Workers/DO経由の中継）を別案として比較する。
- ホスト権威方式でもホストの不正を防げない。ホームランの独立物理はゲストの自己申告結果にも依存する。競技・ランキング導入前に再設計が必要。

## 15. 完了報告の形式

Codexは変更ファイル、設計の判断理由、テストコマンドと実行結果、未実施のテスト、既存ソロへの影響、接続失敗時の動作、無料運用への影響、残課題を報告すること。

本番デプロイ、課金設定変更、外部サービスの契約、秘密情報の登録、破壊的migration、Git pushは明示承認なしに実施しない。まずPhase 0を行い、Phase 1の最小構成を実装・ローカル検証する。Phase 2以降は既存コードと仕様の確認を経て進める。

## 16. 公式参考資料

- Cloudflare Workers Pricing: https://developers.cloudflare.com/workers/platform/pricing/
- Cloudflare Durable Objects Pricing: https://developers.cloudflare.com/durable-objects/platform/pricing/
- Cloudflare Durable Objects Limits: https://developers.cloudflare.com/durable-objects/platform/limits/
- Cloudflare TURN / STUN FAQ: https://developers.cloudflare.com/realtime/turn/faq/
- Cloudflare TURN Credentials（将来用）: https://developers.cloudflare.com/realtime/turn/generate-credentials/
- MDN WebRTC Connectivity: https://developer.mozilla.org/en-US/docs/Web/API/WebRTC_API/Connectivity
- MDN Signaling: https://developer.mozilla.org/en-US/docs/Web/API/WebRTC_API/Signaling_and_video_calling
- MDN DataChannel: https://developer.mozilla.org/en-US/docs/Web/API/WebRTC_API/Using_data_channels
- MDN createDataChannel: https://developer.mozilla.org/en-US/docs/Web/API/RTCPeerConnection/createDataChannel
