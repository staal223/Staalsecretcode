// Nordliv Hub - iPhone-app. Samme API som dashboardet, pakket i en
// iOS-oplevelse: tabs, chat, agent-konsol og live SSE-streaming.
const $ = (id) => document.getElementById(id);
const kr = (n) => `${Number(n || 0).toLocaleString("da-DK")} kr`;
let running = false;
let autopilotEnabled = false;
let activeTab = "hjem";
let activeAgent = "research";
let AGENTS = {};

const ORDER_BADGE = { ny: "blue", behandles: "orange", sendt: "blue", leveret: "green", refunderet: "red" };
const PRODUCT_BADGE = { research: "blue", testing: "orange", scaling: "green", killed: "red" };
const CAMPAIGN_BADGE = { kladde: "grey", aktiv: "green", pauset: "orange", stoppet: "red" };

function esc(s) {
  const d = document.createElement("div");
  d.textContent = s ?? "";
  return d.innerHTML;
}
function dt(iso) {
  return new Date(iso).toLocaleString("da-DK", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
}
function badge(map, status) {
  return `<span class="badge ${map[status] || "grey"}">${status}</span>`;
}

// --- State -------------------------------------------------------------------

async function loadState() {
  const s = await fetch("/api/state").then((r) => r.json());
  AGENTS = s.agents;
  renderKpis(s.kpis);
  renderAutopilot(s.autopilot);
  renderList("m-activity", s.activity.slice(0, 25), (a) => `${esc(a.text)}<span class="meta">${a.agent} · ${dt(a.at)}</span>`, "Ingen aktivitet endnu");
  renderList(
    "m-orders",
    (s.orders || []).slice().reverse().slice(0, 15),
    (o) => `#${o.id} ${esc(o.customer?.name ?? "?")} · ${kr(o.total)}${badge(ORDER_BADGE, o.status)}<span class="meta">${o.items.map((i) => `${i.qty}× ${esc(i.name)}`).join(", ")}</span>`,
    "Ingen ordrer endnu"
  );
  renderList(
    "m-products",
    s.products,
    (p) => `${esc(p.name)}${badge(PRODUCT_BADGE, p.status)}<span class="meta">${esc(p.niche)} · ${kr(p.supplier_price)} → ${kr(p.sale_price)}</span>`,
    "Ingen produkter endnu"
  );
  renderList(
    "m-campaigns",
    s.campaigns,
    (c) => {
      const r = c.results || { spend: 0, revenue: 0 };
      const roas = r.spend > 0 ? (r.revenue / r.spend).toFixed(2) : "–";
      return `${esc(c.product_name)} · ${c.platform}${badge(CAMPAIGN_BADGE, c.status)}<span class="meta">ROAS ${roas} · ${c.creatives.length} kreativer</span>`;
    },
    "Ingen kampagner endnu"
  );
  $("m-brain-version").textContent = `v${s.memory.version}`;
  $("m-strategy").textContent = s.memory.strategy;
  renderList(
    "m-lessons",
    s.memory.lessons.slice().reverse().slice(0, 20),
    (l) => `${esc(l.lesson)}<span class="meta">${l.category}</span>`,
    "Ingen erfaringer endnu"
  );
  $("m-reports").innerHTML =
    (s.reports || [])
      .slice(0, 10)
      .map((r) => `<details><summary>${esc(r.title)}</summary><div class="body">${esc(r.content)}</div></details>`)
      .join("") || `<p class="muted pad">Ingen rapporter endnu</p>`;
  renderChips();
  if (!running) renderChatHistory(s.chat);
}

function renderList(id, items, fmt, emptyText) {
  $(id).innerHTML = items.map((x) => `<li>${fmt(x)}</li>`).join("") || `<li class="muted">${emptyText}</li>`;
}

function renderKpis(k) {
  const roas = k.adSpend > 0 ? (k.revenue / k.adSpend).toFixed(2) : "–";
  $("m-kpis").innerHTML = [
    { label: "Omsætning", value: kr(k.revenue) },
    { label: "Profit", value: kr(k.profit), cls: k.profit > 0 ? "pos" : k.profit < 0 ? "neg" : "" },
    { label: "Ordrer", value: k.orders || 0 },
    { label: "ROAS", value: roas, cls: roas !== "–" && roas >= 2 ? "pos" : roas !== "–" ? "neg" : "" },
  ]
    .map((x) => `<div class="kpi"><div class="label">${x.label}</div><div class="value ${x.cls || ""}">${x.value}</div></div>`)
    .join("");
}

function renderAutopilot(a) {
  autopilotEnabled = a?.enabled ?? false;
  $("m-autopilot").classList.toggle("on", autopilotEnabled);
}

function renderChips() {
  const el = $("m-agent-chips");
  if (el.childElementCount) return;
  el.innerHTML = Object.entries(AGENTS)
    .map(([key, a]) => `<button class="chip ${key === activeAgent ? "active" : ""}" data-agent="${key}">${a.emoji} ${a.label.split(" ")[0].replace("/", "")}</button>`)
    .join("");
  el.querySelectorAll(".chip").forEach((chip) =>
    chip.addEventListener("click", () => {
      activeAgent = chip.dataset.agent;
      el.querySelectorAll(".chip").forEach((c) => c.classList.toggle("active", c === chip));
      $("m-input").focus();
    })
  );
}

function renderChatHistory(chat) {
  if (!chat?.length) return;
  const thread = $("m-chat-thread");
  thread.innerHTML = chat
    .slice(-30)
    .map((m) => `<div class="bubble ${m.role}">${esc(m.content)}</div>`)
    .join("");
}

// --- SSE ----------------------------------------------------------------------

async function streamSSE(url, body, onEvent) {
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: body ? JSON.stringify(body) : "{}",
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error || `HTTP ${res.status}`);
  }
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const parts = buffer.split("\n\n");
    buffer = parts.pop();
    for (const part of parts) {
      const line = part.split("\n").find((l) => l.startsWith("data: "));
      if (line) onEvent(JSON.parse(line.slice(6)));
    }
  }
}

function setBusy(busy) {
  running = busy;
  ["m-btn-review", "m-btn-factory"].forEach((id) => ($(id).disabled = busy));
  document.querySelector(".send-btn").disabled = busy;
}

// --- Konsol-koersler ------------------------------------------------------------

async function consoleRun(url, body, title) {
  if (running) return;
  setBusy(true);
  switchTab("agenter");
  const consoleEl = $("m-console");
  consoleEl.innerHTML = "";
  appendConsole("evt-start", `▶ ${title}`);
  let textNode = null;
  try {
    await streamSSE(url, body, (evt) => {
      if (evt.type === "text") {
        if (!textNode) {
          textNode = document.createElement("span");
          consoleEl.appendChild(textNode);
        }
        textNode.textContent += evt.text;
      } else {
        textNode = null;
        if (evt.type === "stage") appendConsole("evt-stage", `━━ Trin: ${evt.label} ━━`);
        if (evt.type === "tool") appendConsole("evt-tool", `🔧 ${evt.name}`);
        if (evt.type === "tool_result") appendConsole("evt-result", `   ↳ ${short(evt.result)}`);
        if (evt.type === "error") appendConsole("evt-error", `✖ ${evt.error}`);
        if (evt.type === "done") appendConsole("evt-start", "✔ Færdig");
      }
      window.scrollTo(0, document.body.scrollHeight);
    });
  } catch (err) {
    appendConsole("evt-error", `✖ ${err.message}`);
  } finally {
    setBusy(false);
    loadState();
  }
}

function appendConsole(cls, text) {
  const el = document.createElement("div");
  el.className = cls;
  el.textContent = text;
  $("m-console").appendChild(el);
}

function short(obj) {
  const s = typeof obj === "string" ? obj : JSON.stringify(obj);
  return s.length > 110 ? s.slice(0, 110) + "…" : s;
}

// --- Chat -----------------------------------------------------------------------

async function sendChat(message) {
  if (running) return;
  setBusy(true);
  const thread = $("m-chat-thread");
  if (thread.querySelector("p.muted")) thread.innerHTML = "";
  const user = document.createElement("div");
  user.className = "bubble user";
  user.textContent = message;
  thread.appendChild(user);
  const reply = document.createElement("div");
  reply.className = "bubble assistant";
  thread.appendChild(reply);
  window.scrollTo(0, document.body.scrollHeight);
  try {
    await streamSSE("/api/chat", { message }, (evt) => {
      if (evt.type === "text") reply.textContent += evt.text;
      else if (evt.type === "tool") {
        const line = document.createElement("div");
        line.className = "chat-tool";
        line.textContent = `🔧 ${evt.name}`;
        thread.insertBefore(line, reply);
      } else if (evt.type === "error") reply.textContent += `\n✖ ${evt.error}`;
      window.scrollTo(0, document.body.scrollHeight);
    });
  } catch (err) {
    reply.textContent += `\n✖ ${err.message}`;
  } finally {
    setBusy(false);
    loadState();
  }
}

// --- Tabs -------------------------------------------------------------------------

function switchTab(tab) {
  activeTab = tab;
  document.querySelectorAll(".tab-page").forEach((p) => (p.hidden = p.id !== `page-${tab}`));
  document.querySelectorAll(".tab").forEach((t) => t.classList.toggle("active", t.dataset.tab === tab));
  const bar = $("m-input-bar");
  bar.hidden = tab !== "chat" && tab !== "agenter";
  $("m-input").placeholder = tab === "chat" ? "Skriv til din forretning…" : "Giv agenten en opgave…";
  window.scrollTo(0, 0);
}

document.querySelectorAll(".tab").forEach((t) => t.addEventListener("click", () => switchTab(t.dataset.tab)));

$("m-input-bar").addEventListener("submit", (e) => {
  e.preventDefault();
  const text = $("m-input").value.trim();
  if (!text || running) return;
  $("m-input").value = "";
  if (activeTab === "chat") sendChat(text);
  else consoleRun(`/api/agents/${activeAgent}/run`, { task: text }, `${AGENTS[activeAgent]?.emoji ?? ""} ${AGENTS[activeAgent]?.label ?? activeAgent}`);
});

$("m-btn-review").addEventListener("click", () => consoleRun("/api/daily-review", null, "🧠 Daglig review (CEO)"));
$("m-btn-factory").addEventListener("click", () => {
  const niche = prompt("Hvilken niche? (tom = frit valg)", "");
  if (niche === null) return;
  consoleRun("/api/factory/run", { niche }, "🏭 Fabrikken");
});
$("m-autopilot").addEventListener("click", async () => {
  const r = await fetch("/api/autopilot", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ enabled: !autopilotEnabled }),
  }).then((x) => x.json());
  renderAutopilot(r);
});

// PWA service worker
if ("serviceWorker" in navigator) navigator.serviceWorker.register("/app/sw.js").catch(() => {});

loadState();
setInterval(() => {
  if (!running) loadState();
}, 15000);
