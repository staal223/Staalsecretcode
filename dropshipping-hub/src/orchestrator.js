// Orkestratoren koerer en agent: Claude Opus 4.8 med adaptiv taenkning,
// web-soegning og forretningens vaerktoejer i et manuelt tool-use loop.
// Al output streames live til dashboardet via emit-callbacken.
import Anthropic from "@anthropic-ai/sdk";
import { AGENTS } from "./agents.js";
import { toolSchemas, executeTool } from "./tools.js";
import { getState, logActivity } from "./store.js";
import { higgsfieldMode } from "./higgsfield.js";

const client = new Anthropic();
const MODEL = "claude-opus-4-8";
const MAX_ITERATIONS = 15;

// Forretningshjernen + noegletal injiceres i hver agents kontekst,
// saa alle agenter arbejder ud fra samme, opdaterede virkelighed.
function businessContext() {
  const s = getState();
  const products = s.products
    .map((p) => `#${p.id} ${p.name} (${p.niche}) ${p.supplier_price}->${p.sale_price} DKK [${p.status}]`)
    .join("\n") || "(ingen endnu)";
  const campaigns = s.campaigns
    .map((c) => `#${c.id} ${c.product_name} paa ${c.platform} [${c.status}] - hook: ${c.hook} - ${c.creatives.length} kreativer`)
    .join("\n") || "(ingen endnu)";
  const tasks = s.tasks
    .filter((t) => !t.done)
    .map((t) => `#${t.id} [${t.priority}] ${t.title} -> ${t.assignee}`)
    .join("\n") || "(ingen aabne)";
  const orders = s.orders
    .slice(-10)
    .map((o) => `#${o.id} ${o.customer?.name ?? "?"} - ${o.total} DKK [${o.status}] (${o.items.map((i) => `${i.qty}x ${i.name}`).join(", ")})`)
    .join("\n") || "(ingen endnu)";
  const lessons = s.memory.lessons
    .slice(-15)
    .map((l) => `- (${l.category}) ${l.lesson}`)
    .join("\n") || "(ingen endnu)";

  return `
<forretningsdata dato="${new Date().toISOString().slice(0, 10)}" higgsfield="${higgsfieldMode()}">
KPI'er: omsaetning ${s.kpis.revenue} DKK | ${s.kpis.orders} ordrer | profit ${s.kpis.profit} DKK | ad spend ${s.kpis.adSpend} DKK

STRATEGI (v${s.memory.version}):
${s.memory.strategy}

ERFARINGER (seneste):
${lessons}

PRODUKTER:
${products}

KAMPAGNER:
${campaigns}

SENESTE ORDRER:
${orders}

AABNE OPGAVER:
${tasks}
</forretningsdata>`;
}

export async function runAgent(agentKey, userText, emit, { history = [] } = {}) {
  const agent = AGENTS[agentKey];
  if (!agent) throw new Error(`Ukendt agent: ${agentKey}`);

  logActivity(agentKey, `Startet: ${userText.slice(0, 120)}`);
  emit({ type: "start", agent: agentKey, label: agent.label });

  const tools = [
    { type: "web_search_20260209", name: "web_search" },
    ...toolSchemas,
  ];
  // Tidligere chat-ture (ren tekst) foerst; forretningskonteksten injiceres
  // kun i den aktuelle tur, saa historikken ikke fyldes med foraeldede tal.
  const messages = [
    ...history.map((m) => ({ role: m.role, content: m.content })),
    { role: "user", content: businessContext() + "\n\nBesked fra ejeren: " + userText },
  ];

  for (let i = 0; i < MAX_ITERATIONS; i++) {
    const stream = client.messages.stream({
      model: MODEL,
      max_tokens: 64000,
      thinking: { type: "adaptive" },
      // Systemprompten er statisk pr. agent - cache den, saa gentagne
      // runder og koersler kun betaler fuld pris foerste gang.
      system: [{ type: "text", text: agent.system, cache_control: { type: "ephemeral" } }],
      tools,
      messages,
    });

    stream.on("text", (delta) => emit({ type: "text", text: delta }));

    const msg = await stream.finalMessage();
    messages.push({ role: "assistant", content: msg.content });

    // Server-side vaerktoej (web-soegning) ramte iterationsgraensen - fortsaet samme tur
    if (msg.stop_reason === "pause_turn") continue;

    if (msg.stop_reason !== "tool_use") {
      const finalText = msg.content
        .filter((b) => b.type === "text")
        .map((b) => b.text)
        .join("");
      logActivity(agentKey, `Faerdig (${msg.stop_reason})`);
      emit({ type: "done", stop_reason: msg.stop_reason });
      return finalText;
    }

    const toolResults = [];
    for (const block of msg.content) {
      if (block.type !== "tool_use") continue;
      emit({ type: "tool", name: block.name, input: block.input });
      let result;
      try {
        result = await executeTool(agentKey, block.name, block.input);
      } catch (err) {
        result = { ok: false, error: String(err.message || err) };
      }
      emit({ type: "tool_result", name: block.name, result });
      toolResults.push({
        type: "tool_result",
        tool_use_id: block.id,
        content: JSON.stringify(result),
      });
    }
    messages.push({ role: "user", content: toolResults });
  }

  emit({ type: "done", stop_reason: "max_iterations" });
  return "(stoppet: for mange vaerktoejs-runder)";
}
