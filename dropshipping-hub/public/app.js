// Dashboard-logik: henter forretningens tilstand, viser den, og
// streamer agent-koersler live ind i konsollen via SSE-over-fetch.
const $ = (id) => document.getElementById(id);
const kr = (n) => `${Number(n || 0).toLocaleString("da-DK")} kr`;
let running = false;

async function loadState() {
  const state = await fetch("/api/state").then((r) => r.json());
  renderStatus(state);
  renderKpis(state.kpis);
  renderAgents(state.agents);
  renderTasks(state.tasks);
  renderBrain(state.memory);
  renderProducts(state.products);
  renderCampaigns(state.campaigns);
  renderActivity(state.activity);
}

function renderStatus(state) {
  const c = $("status-claude");
  c.textContent = state.claudeConfigured ? "Claude: klar" : "Claude: mangler API-nøgle";
  c.className = "pill " + (state.claudeConfigured ? "pill-ok" : "pill-warn");
  const h = $("status-higgsfield");
  h.textContent = `Higgsfield: ${state.higgsfield}`;
  h.className = "pill " + (state.higgsfield === "live" ? "pill-ok" : "pill-warn");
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
      .map(
        (c) =>
          `<li>${esc(c.product_name)} · ${c.platform}<span class="badge badge-${c.status}">${c.status}</span><span class="meta">${esc(c.hook)} · ${c.creatives.length} kreativer · ${kr(c.daily_budget)}/dag</span></li>`
      )
      .join("") || `<li class="muted">Ingen kampagner endnu</li>`;
}

function renderActivity(activity) {
  $("activity-list").innerHTML =
    activity
      .slice(0, 40)
      .map((a) => `<li>${esc(a.text)}<span class="meta">${a.agent} · ${dt(a.at)}</span></li>`)
      .join("") || `<li class="muted">Ingen aktivitet endnu</li>`;
}

// --- Agent-koersel med live streaming -------------------------------------

async function streamRun(url, body, title) {
  if (running) return;
  running = true;
  const consoleEl = $("console");
  consoleEl.innerHTML = "";
  $("console-title").textContent = title;
  setStatus("kører…", true);
  appendLine("evt-start", `▶ ${title}`);

  try {
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: body ? JSON.stringify(body) : undefined,
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.error || `HTTP ${res.status}`);
    }
    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";
    let textNode = null;

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const parts = buffer.split("\n\n");
      buffer = parts.pop();
      for (const part of parts) {
        const line = part.split("\n").find((l) => l.startsWith("data: "));
        if (!line) continue;
        const evt = JSON.parse(line.slice(6));
        if (evt.type === "text") {
          if (!textNode) {
            textNode = document.createElement("span");
            consoleEl.appendChild(textNode);
          }
          textNode.textContent += evt.text;
        } else {
          textNode = null;
          if (evt.type === "tool") appendLine("evt-tool", `🔧 ${evt.name}(${short(evt.input)})`);
          if (evt.type === "tool_result") appendLine("evt-result", `   ↳ ${short(evt.result)}`);
          if (evt.type === "error") appendLine("evt-error", `✖ Fejl: ${evt.error}`);
          if (evt.type === "done") appendLine("evt-start", `✔ Færdig`);
        }
        consoleEl.scrollTop = consoleEl.scrollHeight;
      }
    }
  } catch (err) {
    appendLine("evt-error", `✖ ${err.message}`);
  } finally {
    running = false;
    setStatus("klar", false);
    loadState();
  }
}

function appendLine(cls, text) {
  const el = document.createElement("div");
  el.className = cls;
  el.textContent = text;
  $("console").appendChild(el);
}

function setStatus(text, busy) {
  $("console-status").textContent = text;
  $("btn-daily-review").disabled = busy;
  document.querySelector("#task-form button").disabled = busy;
}

// --- Hjaelpere --------------------------------------------------------------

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

// --- Events -----------------------------------------------------------------

$("task-form").addEventListener("submit", (e) => {
  e.preventDefault();
  const task = $("task-input").value.trim();
  if (!task) return;
  const agent = $("task-agent").value;
  const label = $("task-agent").selectedOptions[0].textContent;
  $("task-input").value = "";
  streamRun(`/api/agents/${agent}/run`, { task }, label);
});

$("btn-daily-review").addEventListener("click", () =>
  streamRun("/api/daily-review", null, "🧠 Daglig review (CEO)")
);

loadState();
setInterval(() => {
  if (!running) loadState();
}, 15000);
