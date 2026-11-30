// v2v-web client: vanilla ES6, text mode only. Money is the server's: this file
// sends item ids and quantities, never an amount (docs/API.md in v2v-tma).
"use strict";

const $ = (id) => document.getElementById(id);
const state = { topics: [], topic: null, session: null, busy: false, said: new Set(), cart: { items: [] } };

async function api(method, path, body) {
  const res = await fetch("/v1" + path, {
    method,
    headers: body ? { "Content-Type": "application/json" } : {},
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data.error || "HTTP " + res.status);
    err.status = res.status; // a shop link tells 404 (no such demo) from 410 (ended)
    throw err;
  }
  return data;
}

// shopTopicFrom is the demo shop a link opens: ?shop=<slug> (or shop_<slug>) -> "shop_<slug>";
// "" = no ?shop (the topic list), null = a malformed one.
function shopTopicFrom(search) {
  const raw = new URLSearchParams(search).get("shop");
  if (raw === null) return "";
  const slug = raw.startsWith("shop_") ? raw.slice(5) : raw;
  return /^[a-z0-9][a-z0-9_]{2,47}$/.test(slug) ? "shop_" + slug : null;
}

// shortOrder is the part of an order id a person can read out: the last 6 characters, as "#abcdef".
const shortOrder = (id) => "#" + String(id).slice(-6);

function say(who, text) {
  const el = document.createElement("div");
  el.className = "msg " + who;
  el.textContent = text; // never innerHTML: replies are model output
  $("log").append(el);
  $("log").scrollTop = $("log").scrollHeight;
  return el;
}

function qtyOf(id) {
  const l = state.cart.items.find((c) => c.item_id === id);
  return l ? l.quantity : 0;
}

// The catalog: rendered once per topic from /v1/topics, quantities refreshed from the server cart.
function renderCatalog() {
  const items = (state.topic && state.topic.items) || [];
  $("catalog").hidden = !items.length;
  $("catalog-count").textContent = items.length ? `(${items.length})` : "";
  $("items").replaceChildren(...items.map((it) => {
    const row = document.createElement("div");
    row.className = "item";
    row.id = "item-" + it.item_id;
    const icon = document.createElement("div");
    icon.className = "icon";
    icon.textContent = it.icon || "📦";
    const info = document.createElement("div");
    const title = document.createElement("div");
    title.textContent = it.title + (it.badge ? " · " + it.badge : "");
    const desc = document.createElement("div");
    desc.className = "desc";
    desc.textContent = it.description || "";
    const price = document.createElement("div");
    price.className = "price";
    price.textContent = `${it.price_uah} грн`;
    info.append(title, desc, price);
    const qty = document.createElement("div");
    qty.className = "qty";
    const minus = document.createElement("button");
    minus.type = "button"; minus.textContent = "−"; minus.setAttribute("aria-label", "Менше: " + it.title);
    const n = document.createElement("span");
    n.className = "n";
    const plus = document.createElement("button");
    plus.type = "button"; plus.textContent = "+"; plus.setAttribute("aria-label", "Більше: " + it.title);
    minus.onclick = () => bumpQty(it.item_id, -1);
    plus.onclick = () => bumpQty(it.item_id, +1);
    qty.append(minus, n, plus);
    row.append(icon, info, qty);
    return row;
  }));
  syncQty();
}

function syncQty() {
  for (const row of $("items").children) {
    const id = row.id.slice(5);
    const q = qtyOf(id);
    row.querySelector(".n").textContent = q || "";
    row.querySelector("button").disabled = q === 0; // the first button is "−"
  }
}

// Taps are queued and the target is computed when a request runs, so a fast double tap
// is +2, not two requests built from the same stale quantity.
let qtyChain = Promise.resolve();
function bumpQty(itemId, delta) {
  qtyChain = qtyChain.then(() => setQty(itemId, qtyOf(itemId) + delta));
}

async function setQty(itemId, q) {
  if (!state.session || q < 0) return;
  try {
    renderCart(await api("PUT", `/sessions/${state.session}/cart/items/${encodeURIComponent(itemId)}`, { quantity: q }));
  } catch (e) {
    say("bot", "Не вдалося змінити кошик: " + e.message);
  }
}

// HIGHLIGHT_ITEM: the server says which card the answer is about. ADD_TO_CART needs
// nothing here: the response cart (already applied) is what renderCart draws.
function applyUIActions(actions) {
  for (const a of actions || []) {
    if (a.type !== "HIGHLIGHT_ITEM" || !a.payload) continue;
    const row = document.getElementById("item-" + a.payload.item_id);
    if (!row) continue;
    row.scrollIntoView({ behavior: "smooth", block: "center" });
    row.classList.add("hl");
    setTimeout(() => row.classList.remove("hl"), a.payload.duration_ms || 2500);
  }
}

function renderCart(cart) {
  state.cart = cart || { items: [] };
  syncQty();
  const items = state.cart.items || [];
  $("cart").hidden = !state.topic || !state.topic.items.length;
  $("cart-items").replaceChildren(...items.map((it) => {
    const li = document.createElement("li");
    li.textContent = `${it.icon || ""} ${it.title} × ${it.quantity} — ${it.price_uah * it.quantity} грн`;
    return li;
  }));
  $("cart-total").textContent = items.length ? `Разом: ${cart.total_uah} грн` : "Порожньо";
  const missing = state.cart.missing_slots || [];
  $("checkout").disabled = !items.length || missing.length > 0;
  $("checkout-hint").textContent = items.length && missing.length ? "Щоб оформити, завершіть запис у чаті: " + missing.join(", ") + "." : "";
}

// The buttons under the chat: the answers to the slot the bot asks next (`suggestions` from
// the engine), else the topic's own quick prompts.
// A button whose text the client already sent (tapped or typed) is not offered again.
const promptKey = (t) => t.toLowerCase().replace(/[\s.!?…]+$/g, "").replace(/\s+/g, " ").trim();

function renderPrompts(suggestions) {
  const list = (suggestions && suggestions.length ? suggestions : (state.topic && state.topic.quick_prompts) || [])
    .filter((p) => !state.said.has(promptKey(p)));
  $("prompts").replaceChildren(...list.map((p) => {
    const b = document.createElement("button");
    b.type = "button";
    b.textContent = p;
    b.onclick = () => send(p);
    return b;
  }));
}

async function openTopic(t) {
  state.topic = t;
  state.session = null;
  state.said = new Set();
  $("log").replaceChildren();
  $("topics").hidden = true;
  $("chat").hidden = false;
  $("card-name").textContent = `${t.icon || ""} ${t.name}`;
  $("card-tag").textContent = t.tagline || "";
  renderPrompts([]);
  try {
    const s = await api("POST", "/sessions", { topic: t.id });
    state.session = s.session_id;
    if (t.welcome) say("bot", t.welcome);
    renderCatalog();
    renderCart(s.cart);
  } catch (e) {
    say("bot", "Не вдалося почати розмову: " + e.message);
  }
}

async function send(text) {
  if (!state.session || state.busy || !text.trim()) return;
  const sid = state.session;
  state.busy = true;
  state.said.add(promptKey(text));
  say("user", text);
  try {
    const r = await api("POST", `/sessions/${sid}/messages`, { text, lang: "uk" });
    if (sid !== state.session) return; // the topic changed meanwhile: this answer belongs to another conversation
    say("bot", r.reply);
    renderCart(r.cart);
    renderPrompts(r.suggestions);
    applyUIActions(r.ui_actions);
  } catch (e) {
    say("bot", "Помилка: " + e.message);
  } finally {
    state.busy = false;
  }
}

const MAX_REC_SECONDS = 60;
const rec = { mr: null, chunks: [], started: 0, timer: null };

function micSupported() {
  return !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia && window.MediaRecorder);
}

async function toggleMic() {
  if (rec.mr) { rec.mr.stop(); return; }
  stopPlayback(); // tapping the mic interrupts the spoken reply, so it is not recorded back
  if (!state.session || state.busy) return;
  let stream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: true });
  } catch {
    say("bot", "Немає доступу до мікрофона — дозвольте його в браузері або пишіть текстом.");
    return;
  }
  rec.chunks = [];
  rec.mr = new MediaRecorder(stream);
  rec.mr.ondataavailable = (e) => e.data.size && rec.chunks.push(e.data);
  rec.mr.onstop = () => {
    clearTimeout(rec.timer);
    stream.getTracks().forEach((t) => t.stop());
    const type = rec.mr.mimeType || "audio/webm";
    const secs = Math.max(1, Math.round((Date.now() - rec.started) / 1000));
    rec.mr = null;
    $("mic").classList.remove("rec");
    sendVoice(new Blob(rec.chunks, { type }), secs);
  };
  rec.started = Date.now();
  rec.mr.start();
  $("mic").classList.add("rec");
  rec.timer = setTimeout(() => rec.mr && rec.mr.stop(), MAX_REC_SECONDS * 1000);
}

async function sendVoice(blob, secs) {
  if (!state.session || state.busy || !blob.size) return;
  state.busy = true;
  const mine = say("user", "🎤 …");
  try {
    const res = await fetch(`/v1/sessions/${state.session}/voice?seconds=${secs}`, {
      method: "POST", headers: { "Content-Type": blob.type }, body: blob,
    });
    const r = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(r.error || "HTTP " + res.status);
    mine.textContent = r.transcript ? "🎤 " + r.transcript : "🎤";
    say("bot", r.reply);
    renderCart(r.cart);
    renderPrompts(r.suggestions);
    applyUIActions(r.ui_actions);
    if (r.audio_b64) play(r.audio_b64, r.audio_type);
  } catch (e) {
    mine.textContent = "🎤";
    say("bot", "Помилка: " + e.message);
  } finally {
    state.busy = false;
  }
}

let stopPlayback = () => {};

function play(b64, type) {
  stopPlayback(); // never two clips on top of each other
  const bin = atob(b64);
  const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0));
  const url = URL.createObjectURL(new Blob([bytes], { type }));
  const a = new Audio(url);
  const free = () => { URL.revokeObjectURL(url); a.pause(); if (stopPlayback === free) stopPlayback = () => {}; };
  stopPlayback = free;
  a.onended = a.onerror = free;
  a.play().catch(free); // autoplay can be refused; the text is already there
}

async function checkout() {
  try {
    const r = await api("POST", `/sessions/${state.session}/checkout`, {});
    if (r.mock) {
      const el = say("bot", "Замовлення ");
      const num = document.createElement("strong");
      num.textContent = shortOrder(r.order_id);
      el.append(num, " прийнято (демо, без оплати).");
      renderCart(await api("GET", `/sessions/${state.session}/cart`)); // a mock order spends the cart on the server
    } else {
      say("bot", "Оплата недоступна у веб-версії.");
    }
  } catch (e) {
    say("bot", "Не вдалося оформити: " + e.message);
  }
}

function backToTopics() {
  stopPlayback();
  state.topic = null;
  state.session = null;
  $("chat").hidden = true;
  $("catalog").hidden = true;
  $("cart").hidden = true;
  $("topics").hidden = false;
}

// openShop: a link to one demo shop opens its chat only — no topic list, no way back to it.
async function openShop(id) {
  $("back").hidden = true;
  const fail = (text) => { $("topics").textContent = text; };
  if (id === null) return fail("Некоректне посилання на демо.");
  try {
    const t = await api("GET", "/topics/" + encodeURIComponent(id));
    document.title = t.name;
    openTopic(t);
  } catch (e) {
    fail(e.status === 404 ? "Демо-магазин не знайдено. Перевірте посилання."
      : e.status === 410 ? "Термін дії цього демо завершився."
      : "Сервіс тимчасово недоступний.");
  }
}

async function init() {
  $("form").onsubmit = (ev) => { ev.preventDefault(); const v = $("text").value; $("text").value = ""; send(v); };
  $("checkout").onclick = checkout;
  $("back").onclick = backToTopics;
  // a text-only engine reports voice_in:false; an older one has no /features, so assume voice is there
  const features = await api("GET", "/features").catch(() => ({ voice_in: true }));
  if (micSupported() && features.voice_in !== false) { $("mic").hidden = false; $("mic").onclick = toggleMic; }
  const shop = shopTopicFrom(window.location.search);
  if (shop !== "") return openShop(shop);
  try {
    state.topics = await api("GET", "/topics");
  } catch (e) {
    $("topics").textContent = "Сервіс тимчасово недоступний.";
    return;
  }
  $("topics").replaceChildren(...state.topics.map((t) => {
    const b = document.createElement("button");
    b.className = "topic";
    b.type = "button";
    const name = document.createElement("b");
    name.textContent = `${t.icon || ""} ${t.name}`;
    const tag = document.createElement("small");
    tag.textContent = t.tagline || "";
    b.append(name, tag);
    b.onclick = () => openTopic(t);
    return b;
  }));
}

init();
