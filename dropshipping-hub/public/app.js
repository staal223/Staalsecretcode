// Dashboard-logik: henter forretningens tilstand, viser den, og
// streamer agent-koersler, chat og fabrik live via SSE-over-fetch.
const $ = (id) => document.getElementById(id);
const kr = (n) => `${Number(n || 0).toLocaleString("da-DK")} kr`;
let running = false;
let autopilotEnabled = false;

async function loadState() {
  const state = await fetch("/api/state").then((r) => r.json());
  renderStatus(state);
  renderKpis(state.kpis);
  renderAgents(state.agents);
  renderTasks(state.tasks);
  renderOrders(state.orders);
  renderBrain(state.memory);
  renderReports(state.reports);
  renderProducts(state.products);
  renderCampaigns(state.campaigns);
  renderActivity(state.activity);
  renderChatHistory(state.chat);
}

function renderStatus(state) {
  const c = $("status-claude");
  c.textContent = state.claudeConfigured ? "Claude: klar" : "Claude: mangler API-nøgle";
  c.className = "pill " + (state.claudeConfigured ? "pill-ok" : "pill-warn");
  const h = $("status-higgsfield");
  h.textContent = `Higgsfield: ${state.higgsfield}`;
  h.className = "pill " + (state.higgsfield === "live" ? "pill-ok" : "pill-warn");
  autopilotEnabled = state.autopilot?.enabled ?? false;
  const a = $("btn-autopilot");
  a.textContent = `🤖 Autopilot: ${autopilotEnabled ? "til" : "fra"}`;
  a.className = "pill pill-btn " + (autopilotEnabled ? "pill-ok" : "pill-dim");
}

function renderKpis(k) {
  const roas = k.adSpend > 0 ? (k.revenue / k.adSpend).toFixed(2) : "–";
  $("kpis").innerHTML = [
    { label: "Omsætning", value: kr(k.revenue) },
    { label: "Ordrer", value: k.orders || 0 },
    { label: "Profit", value: kr(k.profit), cls: k.profit > 0 ? "pos" : k.profit < 0 ? "neg" : "" },
    { label: "Ad spend", value: kr(k.adSpend) },
    { label: "ROAS", value: roas, cls: roas !== "–" && roas >= 2 ? "pos" : roas !== "–" ? "neg" : "" },
  ]
    .map((x) => `<div class="kpi"><div class="label">${x.label}</div><div class="value ${x.cls || ""}">${x.value}</div></div>`)
    .join("");
}

function renderAgents(agents) {
  $("agent-list").innerHTML = Object.entries(agents)
    .map(
      ([key, a]) => `
      <div class="agent">
        <div class="agent-head">
          <span class="name">${a.emoji} ${a.label}</span>
          <button class="btn btn-sm" data-agent="${key}">Vælg</button>
        </div>
        <div class="desc">${a.description}</div>
      </div>`
    )
    .join("");
  const select = $("task-agent");
  if (!select.options.length) {
    select.innerHTML = Object.entries(agents)
      .map(([key, a]) => `<option value="${key}">${a.emoji} ${a.label}</option>`)
      .join("");
  }
  document.querySelectorAll("[data-agent]").forEach((btn) =>
    btn.addEventListener("click", () => {
      select.value = btn.dataset.agent;
      $("task-input").focus();
    })
  );
}

function renderTasks(tasks) {
  $("task-list").innerHTML =
    tasks
      .slice()
      .sort((a, b) => a.done - b.done)
      .slice(0, 25)
      .map(
        (t) =>
          `<li class="${t.done ? "done" : ""}">${esc(t.title)}<span class="meta">→ ${t.assignee} · ${t.priority}</span></li>`
      )
      .join("") || `<li class="muted">Ingen opgaver endnu</li>`;
}

function renderOrders(orders) {
  $("order-list").innerHTML =
    (orders || [])
      .slice()
      .reverse()
      .slice(0, 25)
      .map(
        (o) =>
          `<li>#${o.id} ${esc(o.customer?.name ?? "?")} · ${kr(o.total)}<span class="badge badge-ordre-${o.status}">${o.status}</span><span class="meta">${o.items.map((i) => `${i.qty}× ${esc(i.name)}`).join(", ")} · ${o.payment_method} · ${dt(o.at)}</span></li>`
      )
      .join("") || `<li class="muted">Ingen ordrer endnu – åbn butikken og test checkout</li>`;
}

function renderBrain(memory) {
  $("brain-version").textContent = `v${memory.version}`;
  $("brain-strategy").textContent = memory.strategy;
  $("brain-lessons").innerHTML =
    memory.lessons
      .slice()
      .reverse()
      .slice(0, 30)
      .map((l) => `<li>${esc(l.lesson)}<span class="meta">${l.category} · ${dt(l.at)}</span></li>`)
      .join("") || `<li class="muted">Ingen erfaringer endnu – kør agenterne, så lærer forretningen</li>`;
}

function renderReports(reports) {
  $("report-list").innerHTML =
    (reports || [])
      .slice(0, 20)
      .map(
        (r) => `
        <details class="report">
          <summary>${esc(r.title)}<span class="meta">${dt(r.at)}</span></summary>
          <div class="report-body">${esc(r.content)}</div>
        </details>`
      )
      .join("") || `<p class="muted">Ingen rapporter endnu – kør en daglig review</p>`;
}

function renderProducts(products) {
  $("product-list").innerHTML =
    products
      .map(
        (p) =>
          `<li>${esc(p.name)}<span class="badge badge-${p.status}">${p.status}</span><span class="meta">${esc(p.niche)} · ${kr(p.supplier_price)} → ${kr(p.sale_price)}</span></li>`
      )
      .join("") || `<li class="muted">Ingen produkter endnu – sæt research-agenten i gang</li>`;
}

function renderCampaigns(campaigns) {
  $("campaign-list").innerHTML =
    campaigns
      .map((c) => {
        const r = c.results || { spend: 0, revenue: 0, orders: 0 };
        const roas = r.spend > 0 ? (r.revenue / r.spend).toFixed(2) : "–";
        const creatives = c.creatives
          .map((cr, i) => {
            const label = `${cr.type} ${i + 1}${cr.simulated ? " (sim)" : ""}`;
            return cr.urls?.length
              ? `<a href="${encodeURI(cr.urls[0])}" target="_blank" rel="noopener">${label} ✓</a>`
              : `<span class="muted">${label} (${cr.status || "pending"})</span>`;
          })
          .join(" · ");
        return `<li>${esc(c.product_name)} · ${c.platform}<span class="badge badge-${c.status}">${c.status}</span>
          <span class="meta">${esc(c.hook)}</span>
          <span class="meta">Forbrug ${kr(r.spend)} · Omsætning ${kr(r.revenue)} · ${r.orders} ordrer · ROAS ${roas}</span>
          ${creatives ? `<span class="meta">${creatives}</span>` : ""}</li>`;
      })
      .join("") || `<li class="muted">Ingen kampagner endnu</li>`;
}

function renderActivity(activity) {
  $("activity-list").innerHTML =
    activity
      .slice(0, 40)
      .map((a) => `<li>${esc(a.text)}<span class="meta">${a.agent} · ${dt(a.at)}</span></li>`)
      .join("") || `<li class="muted">Ingen aktivitet endnu</li>`;
}

function renderChatHistory(chat) {
  if (running) return; // ikke mens en stream skriver i traaden
  const thread = $("chat-thread");
  if (!chat?.length) return;
  thread.innerHTML = chat
    .slice(-30)
    .map((m) => `<div class="bubble bubble-${m.role}">${esc(m.content)}</div>`)
    .join("");
  thread.scrollTop = thread.scrollHeight;
}

// --- Generisk SSE-stream ----------------------------------------------------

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

// --- Konsol-koersler (agent + fabrik + daglig review) ------------------------

async function consoleRun(url, body, title) {
  if (running) return;
  running = true;
  const consoleEl = $("console");
  consoleEl.innerHTML = "";
  $("console-title").textContent = title;
  setBusy(true);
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
        if (evt.type === "stage") appendConsole("evt-stage", `\n━━ Trin: ${evt.label} ━━`);
        if (evt.type === "tool") appendConsole("evt-tool", `🔧 ${evt.name}(${short(evt.input)})`);
        if (evt.type === "tool_result") appendConsole("evt-result", `   ↳ ${short(evt.result)}`);
        if (evt.type === "error") appendConsole("evt-error", `✖ Fejl: ${evt.error}`);
        if (evt.type === "done") appendConsole("evt-start", `✔ Færdig`);
      }
      consoleEl.scrollTop = consoleEl.scrollHeight;
    });
  } catch (err) {
    appendConsole("evt-error", `✖ ${err.message}`);
  } finally {
    running = false;
    setBusy(false);
    loadState();
  }
}

function appendConsole(cls, text) {
  const el = document.createElement("div");
  el.className = cls;
  el.textContent = text;
  $("console").appendChild(el);
}

// --- Chat --------------------------------------------------------------------

async function sendChat(message) {
  if (running) return;
  running = true;
  setBusy(true);
  const thread = $("chat-thread");
  if (thread.querySelector("p.muted")) thread.innerHTML = "";

  const userBubble = document.createElement("div");
  userBubble.className = "bubble bubble-user";
  userBubble.textContent = message;
  thread.appendChild(userBubble);

  const replyBubble = document.createElement("div");
  replyBubble.className = "bubble bubble-assistant";
  thread.appendChild(replyBubble);
  thread.scrollTop = thread.scrollHeight;

  try {
    await streamSSE("/api/chat", { message }, (evt) => {
      if (evt.type === "text") {
        replyBubble.textContent += evt.text;
      } else if (evt.type === "tool") {
        const line = document.createElement("div");
        line.className = "chat-tool";
        line.textContent = `🔧 ${evt.name}`;
        thread.insertBefore(line, replyBubble);
      } else if (evt.type === "error") {
        replyBubble.textContent += `\n✖ ${evt.error}`;
      }
      thread.scrollTop = thread.scrollHeight;
    });
  } catch (err) {
    replyBubble.textContent += `\n✖ ${err.message}`;
  } finally {
    running = false;
    setBusy(false);
    loadState();
  }
}

// --- Hjaelpere -----------------------------------------------------------------

function setBusy(busy) {
  $("console-status").textContent = busy ? "kører…" : "klar";
  ["btn-daily-review", "btn-factory"].forEach((id) => ($(id).disabled = busy));
  document.querySelectorAll(".task-form button").forEach((b) => (b.disabled = busy));
}

function esc(s) {
  const div = document.createElement("div");
  div.textContent = s ?? "";
  return div.innerHTML;
}
function dt(iso) {
  return new Date(iso).toLocaleString("da-DK", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
}
function short(obj) {
  const s = typeof obj === "string" ? obj : JSON.stringify(obj);
  return s.length > 140 ? s.slice(0, 140) + "…" : s;
}

// --- Events --------------------------------------------------------------------

$("task-form").addEventListener("submit", (e) => {
  e.preventDefault();
  const task = $("task-input").value.trim();
  if (!task) return;
  const agent = $("task-agent").value;
  const label = $("task-agent").selectedOptions[0].textContent;
  $("task-input").value = "";
  consoleRun(`/api/agents/${agent}/run`, { task }, label);
});

$("chat-form").addEventListener("submit", (e) => {
  e.preventDefault();
  const message = $("chat-input").value.trim();
  if (!message) return;
  $("chat-input").value = "";
  sendChat(message);
});

$("btn-daily-review").addEventListener("click", () =>
  consoleRun("/api/daily-review", null, "🧠 Daglig review (CEO)")
);

$("btn-factory").addEventListener("click", () => {
  const niche = prompt("Hvilken niche skal fabrikken arbejde i? (tom = frit valg)", "");
  if (niche === null) return;
  consoleRun("/api/factory/run", { niche }, "🏭 Fabrikken: research → kreativ → pris → CEO");
});

$("btn-autopilot").addEventListener("click", async () => {
  const r = await fetch("/api/autopilot", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ enabled: !autopilotEnabled }),
  }).then((x) => x.json());
  autopilotEnabled = r.enabled;
  loadState();
});

$("btn-refresh-creatives").addEventListener("click", async () => {
  await fetch("/api/creatives/refresh", { method: "POST" });
  loadState();
});

loadState();
setInterval(() => {
  if (!running) loadState();
}, 15000);
