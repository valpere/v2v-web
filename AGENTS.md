# AGENTS.md — v2v-web

The **plain web frontend** of the v2v voice/text concierge: a browser client plus
a small backend-for-frontend (BFF) that serves it and forwards `/v1` to the
engine (`~/wrk/demo/v2v-demo/v2v-demo`, packages `internal/webapi`,
`internal/shop`). It holds **no conversation or pricing logic** — sessions,
topics, the grounded dialogue, catalog, cart and order amounts all live in the
engine. Sibling frontends of the same engine: v2v-bot (Telegram) and v2v-tma
(Telegram Mini App).

**Status: live at https://web.pere.org.ua since 2026-10-18** — topic picker,
text and voice dialogue, catalog grid with a cart, mock checkout; `/v1` proxy with
anonymous visitor principals and abuse limits. `docs/HANDOFF.md` lists what is left.

## Architecture

```
browser ──► v2v-web (static + /v1 proxy) ──► engine /v1 (WEB_ADDR) ──► LLM / STT / TTS
            cookie v2v_visitor ─► X-Principal: web:<id> + Bearer <ENGINE_KEY>
```

The API is the engine's end-user API: contract in `~/wrk/demo/v2v-demo/v2v-tma/docs/API.md`,
implementation notes in `v2v-demo/docs/web-api.md`. Browsers carry no Telegram
`initData`, so this server vouches for each visitor (see `internal/server`).

## Guardrails
1. **Text mode is the default and costs nothing.** Cloud voice only on an explicit
   user action; free browser speech APIs otherwise.
2. **Money is server-side only.** The client sends item ids and quantities, never a
   price or an amount; checkout carries no amounts. There is no Stars payment on
   the plain web (Stars need Telegram): checkout is `mock` here until another
   payment method is decided.
3. **A client never chooses its principal.** The BFF strips `X-Principal` and
   `Authorization` from the browser request and sets its own; the engine key
   (`ENGINE_KEY`) never reaches the browser.
4. **Model output is text, never HTML:** render replies with `textContent`.
5. **Limits are an allowlist:** `rulesFor` in `internal/server/limits.go` counts only `POST /v1/sessions`, `POST …/messages` and `POST …/voice`. Any new route that spends money (voice, …) must be added there in the same change.
6. **CSRF and browser hardening live in `internal/server/guard.go`:** state-changing `/v1` requests need a same-origin `Sec-Fetch-Site`/`Origin` and `Content-Type: application/json`; CSP is `default-src 'self'`, so the client must never use inline script/style or `innerHTML`.
7. Every `/v1` error is shown to the user in plain words; a `502` means the engine is down.

## Conventions
- Go 1.26+, standard library first, no frameworks. Frontend: vanilla ES6+, plain CSS,
  no bundler (`node --check` in `make check`).
- `make check` (gofmt, vet, `go test -race`, `node --check`, build) must pass before
  every commit. Test first for bug fixes; never rewrite tests together with the code
  they cover.
- No secrets in code or logs; config from env (`.env.example`): `ENGINE_URL`,
  `ENGINE_KEY`, `ADDR`, `WEB_DIR`. Never commit `.env*`.
- The repo is **public**: do not describe an open weakness in commits, issues or
  tracked docs before it is fixed.
- Work on a branch and open a PR (`<type>-<slug>`); one commit per logical change.
- `./tmp/` is gitignored scratch; scripts you reuse go to `./minions/` (Bash, not Python).
- Do not write to other repositories (v2v-demo, v2v-tma, v2v-bot) without explicit
  approval from Valentyn; write instructions into `./tmp/<project>-<topic>.md` instead.
- Communicate in Ukrainian; code, identifiers and comments in English; user-facing
  strings may be Ukrainian.

## Layout
- `cmd/v2v-web/` — wiring and graceful shutdown
- `internal/server/` — static files, `/healthz`, `/v1` reverse proxy, visitor cookie, limits, CSRF guard
- `internal/limit/` — fixed-window counters behind the limits
- `deploy/` — systemd unit and Caddyfile (`docs/DEPLOY.md`)
- `web/` — the client (`index.html`, `assets/app.js`, `assets/app.css`)
- `docs/HANDOFF.md` — status and ordered backlog

## Verification
`make check`; then run the engine with `WEB_ADDR=127.0.0.1:8091 WEB_TRUSTED_KEY=<ENGINE_KEY>`,
`make run` here, open http://127.0.0.1:8086 and pick a topic.
