# Handoff — v2v-web

State on 2026-11-29: **live at https://web.pere.org.ua since 2026-10-18** (`docs/DEPLOY.md`) —
topic picker, text and voice dialogue, catalog grid with a cart, mock checkout, `/v1`
reverse proxy with anonymous visitor principals and abuse limits.

## 0. Read first
- Contract: `~/wrk/demo/v2v-demo/v2v-tma/docs/API.md` (`/v1` topics, sessions,
  messages, cart, checkout). Engine notes: `v2v-demo/docs/web-api.md`.
- This repo implements the *client* and a BFF. Do not add conversation or pricing
  logic: that is the engine's.

**Demo shop link:** `?shop=<slug>` (or `shop_<slug>`) opens that shop's chat only
(`GET /v1/topics/shop_<slug>`, `openShop` in `app.js`): no topic list, no "← Теми", the
page title is the shop's name. `404` / `410` / a malformed slug show a fixed line, never the
other topics. The BFF passes the engine's status through (test `TestTopicByIDIsProxiedWithItsStatus`).
Browser check in v2v-demo: `minions/e2e.sh web-shop 'http://127.0.0.1:8086/?shop=<slug>'`
(engine with `TENANTS_DIR`).

## 1. Backlog (in order)

1. ~~Engine: trusted-frontend auth~~ **DONE 2026-10-15** (v2v-demo PR #12): engine `WEB_TRUSTED_KEY` (>= 32 chars, loopback `WEB_ADDR`, not with `WEB_DEV_AUTH`) + `Authorization: Bearer <key>` + `X-Principal: web:<id>` (`id` = 1–64 of `[A-Za-z0-9_-]`). Set the same value here as `ENGINE_KEY`. Verified locally: visitor cookie keeps one session pool, a visitor without the cookie gets 404 on another's session, a wrong key straight at the engine is 401. The ids this server mints are 128-bit random; the engine only checks shape, so never derive one from client input.
2. ~~Abuse limits at the BFF~~ **DONE 2026-10-15** (`internal/server/limits.go`, `internal/limit`): messages per visitor 15/min + 200/day, per IP 30/min + 400/day, whole site 1000/day (raised 2026-10-18; was 6/60, 12/120, 150) (Kyiv midnight, separate from the engine's 300/day shared with the bot); new sessions 10/h per visitor, 20/h per IP; 429 + Retry-After; counters in memory (lost on restart). Behind a proxy set `TRUST_PROXY=1`. Engine side: per-principal daily cap `WEB_PRINCIPAL_DAILY_TURNS` (v2v-demo PR #13). Limits are fixed-window (a burst can straddle a boundary: up to 2× for a moment) and in memory (reset on restart); cookie-less clients are bounded by the IP rules, IPv6 by /64. A request the engine rejects is refunded.
3. **Voice — done (2026-10-15).** The 🎤 button records (MediaRecorder, <= 60 s) and posts the raw audio to `POST /v1/sessions/{id}/voice?seconds=N`; the reply carries `transcript` + `audio_b64`, which the client plays. Text mode stays the default. Not built: SSE, streaming TTS, a stop button for playback.
4. ~~Voice-to-UI~~ **DONE**: a catalog grid per topic with +/- (PUT `/cart/items/{id}`);
   `HIGHLIGHT_ITEM` marks the card, `ADD_TO_CART` shows through the returned `cart`.
5. **Checkout.** Plain web cannot pay with Stars: the engine always checks out `web:`
   principals in mock mode ("order placed (demo)"); a real method is a product decision.
6. ~~Deploy~~ **DONE 2026-10-18**: unit `v2v-web` behind Caddy on the engine's Oracle
   host (`docs/DEPLOY.md`); v2v-demo `minions/srv.sh web` operates it.
7. **Polish.** Language switch (`lang` uk|en), accessibility pass, a proper
   empty/error state, copy.

## 2. Local run
Engine: `WEB_ADDR=127.0.0.1:8091 WEB_TRUSTED_KEY=<same as ENGINE_KEY> CHECKOUT=mock` (+ the usual dialog
backend keys). Here: `.env` from `.env.example`, `make run`, open
http://127.0.0.1:8086.
