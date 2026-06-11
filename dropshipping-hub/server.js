// Dropshipping Agent Hub - server.
// Serverer dashboardet og eksponerer API'et: forretningens tilstand
// samt agent-koersler streamet som Server-Sent Events.
import express from "express";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { getState } from "./src/store.js";
import { AGENTS } from "./src/agents.js";
import { runAgent } from "./src/orchestrator.js";
import { higgsfieldMode } from "./src/higgsfield.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();
app.use(express.json());
app.use(express.static(path.join(__dirname, "public")));

const DAILY_REVIEW_TASK =
  "Koer den daglige review: gennemgaa KPI'er, produkter, kampagner og aabne opgaver. " +
  "Beslut konkret hvad der skal draebes, skaleres eller testes. Opret opgaver til de relevante agenter, " +
  "gem mindst én ny erfaring, og opdater strategien hvis tallene peger paa det. " +
  "Afslut med en kort statusrapport til ejeren.";

app.get("/api/state", (_req, res) => {
  const agents = Object.fromEntries(
    Object.entries(AGENTS).map(([key, a]) => [key, { label: a.label, emoji: a.emoji, description: a.description }])
  );
  res.json({
    ...getState(),
    agents,
    higgsfield: higgsfieldMode(),
    claudeConfigured: Boolean(process.env.ANTHROPIC_API_KEY),
  });
});

// Koerer en agent og streamer output som Server-Sent Events
async function streamAgentRun(res, agentKey, task) {
  res.setHeader("Content-Type", "text/event-stream");
  res.setHeader("Cache-Control", "no-cache");
  res.setHeader("Connection", "keep-alive");
  res.flushHeaders();

  const emit = (event) => res.write(`data: ${JSON.stringify(event)}\n\n`);
  try {
    await runAgent(agentKey, task, emit);
  } catch (err) {
    emit({ type: "error", error: String(err.message || err) });
  }
  res.end();
}

app.post("/api/agents/:agent/run", (req, res) => {
  const { agent } = req.params;
  const task = (req.body?.task || "").trim();
  if (!AGENTS[agent]) return res.status(404).json({ error: `Ukendt agent: ${agent}` });
  if (!task) return res.status(400).json({ error: "Feltet 'task' mangler" });
  if (!process.env.ANTHROPIC_API_KEY) {
    return res.status(503).json({ error: "ANTHROPIC_API_KEY er ikke sat - se .env.example" });
  }
  return streamAgentRun(res, agent, task);
});

// Daglig review: CEO-agenten gennemgaar hele forretningen og udvikler strategien
app.post("/api/daily-review", (_req, res) => {
  if (!process.env.ANTHROPIC_API_KEY) {
    return res.status(503).json({ error: "ANTHROPIC_API_KEY er ikke sat - se .env.example" });
  }
  return streamAgentRun(res, "ceo", DAILY_REVIEW_TASK);
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
  console.log(`Dropshipping Agent Hub koerer paa http://localhost:${PORT}`);
  console.log(`Claude: ${process.env.ANTHROPIC_API_KEY ? "konfigureret" : "MANGLER (saet ANTHROPIC_API_KEY)"} | Higgsfield: ${higgsfieldMode()}`);
});
