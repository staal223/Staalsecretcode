// Dropshipping Agent Hub - server.
// Serverer dashboardet og eksponerer API'et: forretningens tilstand,
// agent-koersler, chat, fabriks-pipeline og autopilot - streamet som SSE.
import express from "express";
import path from "node:path";
import { fileURLToPath } from "node:url";
import Stripe from "stripe";
import { getState, save, logActivity, nextId } from "./src/store.js";
import { AGENTS } from "./src/agents.js";
import { runAgent } from "./src/orchestrator.js";
import { refreshPendingCreatives } from "./src/tools.js";
import { higgsfieldMode } from "./src/higgsfield.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();

// Rigtige betalinger via Stripe naar STRIPE_SECRET_KEY er sat - ellers testtilstand
const stripe = process.env.STRIPE_SECRET_KEY ? new Stripe(process.env.STRIPE_SECRET_KEY) : null;

// Goer en betalt/bekraeftet ordre faerdig: KPI'er, fulfilment-opgave og aktivitet
function finalizeOrder(order) {
  const s = getState();
  const cogs = order.items.reduce((sum, i) => {
    const p = s.products.find((x) => x.id === i.product_id);
    return sum + (p?.supplier_price ?? 0) * i.qty;
  }, 0);
  order.status = "ny";
  order.paid_at = new Date().toISOString();
  s.kpis.revenue += order.total;
  s.kpis.orders += 1;
  s.kpis.profit += order.total - cogs;
  s.tasks.push({
    id: nextId(s.tasks),
    title: `Fulfil ordre #${order.id}: ${order.items.map((i) => `${i.qty}x ${i.name}`).join(", ")} til ${order.customer.name}`,
    assignee: "ejer",
    priority: "hoej",
    done: false,
    createdAt: order.paid_at,
  });
  save();
  logActivity("shop", `Ordre #${order.id} betalt: ${order.total} DKK fra ${order.customer.name}${order.test_mode ? " (test)" : ""}`);
}

// Stripe-webhook skal have raa body til signatur-tjek - registreres FOER express.json()
app.post("/api/stripe/webhook", express.raw({ type: "application/json" }), (req, res) => {
  if (!stripe) return res.status(503).json({ error: "Stripe er ikke konfigureret" });
  let event;
  try {
    event = process.env.STRIPE_WEBHOOK_SECRET
      ? stripe.webhooks.constructEvent(req.body, req.headers["stripe-signature"], process.env.STRIPE_WEBHOOK_SECRET)
      : JSON.parse(req.body);
  } catch (err) {
    return res.status(400).send(`Webhook-fejl: ${err.message}`);
  }
  if (event.type === "checkout.session.completed") {
    const s = getState();
    const order = s.orders.find((o) => o.id === Number(event.data.object.metadata?.order_id));
    if (order && order.status === "afventer") finalizeOrder(order);
  }
  res.json({ received: true });
});

app.use(express.json());
app.use(express.static(path.join(__dirname, "public")));

app.get("/api/health", (_req, res) => res.json({ ok: true }));

const DAILY_REVIEW_TASK =
  "Koer den daglige review: gennemgaa KPI'er, produkter, kampagner og aabne opgaver. " +
  "Beslut konkret hvad der skal draebes, skaleres eller testes. Opret opgaver til de relevante agenter, " +
  "gem mindst én ny erfaring, og opdater strategien hvis tallene peger paa det. " +
  "Afslut med save_report og en kort statusrapport til ejeren.";

// Fabriks-pipelinen: hele produktrejsen i én koersel
const FACTORY_STAGES = (niche) => [
  [
    "research",
    `Find ét nyt vinderprodukt${niche ? ` i nichen "${niche}"` : ""} via web-soegning. ` +
      "Gem det med save_product med realistiske DKK-priser og saet status til testing. Kun ét produkt.",
  ],
  [
    "creative",
    "Tag det nyeste produkt med status testing og byg en komplet TikTok-kampagne: " +
      "skriv hooks, opret kampagnen med create_campaign, og generer mindst én video og ét billede via Higgsfield.",
  ],
  [
    "pricing",
    "Gennemgaa det nyeste produkt og dets kampagne: vurder margin (sigt efter 3x markup), " +
      "anbefal salgspris og dagligt budget, og opdater hvis noedvendigt.",
  ],
  [
    "ceo",
    "Opsummer fabrikskoerslen for ejeren: hvad blev fundet, lavet og besluttet, og hvad er naeste skridt. " +
      "Gem en erfaring med add_lesson hvis der er noget at laere.",
  ],
];

function requireClaude(res) {
  if (!process.env.ANTHROPIC_API_KEY) {
    res.status(503).json({ error: "ANTHROPIC_API_KEY er ikke sat - se .env.example" });
    return false;
  }
  return true;
}

function openSse(res) {
  res.setHeader("Content-Type", "text/event-stream");
  res.setHeader("Cache-Control", "no-cache");
  res.setHeader("Connection", "keep-alive");
  res.flushHeaders();
  return (event) => res.write(`data: ${JSON.stringify(event)}\n\n`);
}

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

// Koer en enkelt agent med en opgave
app.post("/api/agents/:agent/run", async (req, res) => {
  const { agent } = req.params;
  const task = (req.body?.task || "").trim();
  if (!AGENTS[agent]) return res.status(404).json({ error: `Ukendt agent: ${agent}` });
  if (!task) return res.status(400).json({ error: "Feltet 'task' mangler" });
  if (!requireClaude(res)) return;

  const emit = openSse(res);
  try {
    await runAgent(agent, task, emit);
  } catch (err) {
    emit({ type: "error", error: String(err.message || err) });
  }
  res.end();
});

// Flersamtale-chat med CEO'en - historik persisteres i forretningens lager
app.post("/api/chat", async (req, res) => {
  const message = (req.body?.message || "").trim();
  if (!message) return res.status(400).json({ error: "Feltet 'message' mangler" });
  if (!requireClaude(res)) return;

  const s = getState();
  const history = s.chat.slice(-20).map((m) => ({ role: m.role, content: m.content }));
  s.chat.push({ role: "user", content: message, at: new Date().toISOString() });
  s.chat = s.chat.slice(-60);
  save();

  const emit = openSse(res);
  try {
    const reply = await runAgent("ceo", message, emit, { history });
    if (reply) {
      s.chat.push({ role: "assistant", content: reply, at: new Date().toISOString() });
      s.chat = s.chat.slice(-60);
      save();
    }
  } catch (err) {
    emit({ type: "error", error: String(err.message || err) });
  }
  res.end();
});

// Fabriks-pipeline: research -> kreativ -> pris -> CEO i én stream
app.post("/api/factory/run", async (req, res) => {
  if (!requireClaude(res)) return;
  const niche = (req.body?.niche || "").trim();

  const emit = openSse(res);
  try {
    for (const [agentKey, task] of FACTORY_STAGES(niche)) {
      emit({ type: "stage", agent: agentKey, label: AGENTS[agentKey].label });
      await runAgent(agentKey, task, emit);
    }
  } catch (err) {
    emit({ type: "error", error: String(err.message || err) });
  }
  res.end();
});

// Daglig review: CEO-agenten gennemgaar hele forretningen og udvikler strategien
app.post("/api/daily-review", async (_req, res) => {
  if (!requireClaude(res)) return;
  const emit = openSse(res);
  try {
    getState().autopilot.lastRun = new Date().toISOString();
    save();
    await runAgent("ceo", DAILY_REVIEW_TASK, emit);
  } catch (err) {
    emit({ type: "error", error: String(err.message || err) });
  }
  res.end();
});

// Autopilot til/fra
app.post("/api/autopilot", (req, res) => {
  const s = getState();
  s.autopilot.enabled = Boolean(req.body?.enabled);
  save();
  logActivity("system", `Autopilot ${s.autopilot.enabled ? "slaaet til" : "slaaet fra"}`);
  res.json(s.autopilot);
});

// --- Webshoppen -------------------------------------------------------------

app.get("/shop", (_req, res) => res.sendFile(path.join(__dirname, "public", "shop.html")));

// Udgivne produkter til butikken (har produktside og er ikke draebt).
// Faerdige Higgsfield-billeder fra produktets kampagner bruges som produktfotos.
app.get("/api/shop/products", (_req, res) => {
  const s = getState();
  const published = s.products
    .filter((p) => p.page && p.status !== "killed")
    .map((p) => {
      const images = s.campaigns
        .filter((c) => c.product_id === p.id)
        .flatMap((c) => c.creatives)
        .filter((cr) => cr.type === "billede" && cr.urls?.length)
        .map((cr) => cr.urls[0]);
      return {
        id: p.id,
        name: p.name,
        niche: p.niche,
        price: p.sale_price,
        page: p.page,
        images,
      };
    });
  res.json(published);
});

// Checkout: opret ordre. Med Stripe: betalingsside + webhook-bekraeftelse.
// Uden Stripe: testtilstand hvor ordren bekraeftes med det samme.
app.post("/api/orders", async (req, res) => {
  const s = getState();
  const { items, customer, payment_method } = req.body || {};
  if (!Array.isArray(items) || !items.length) return res.status(400).json({ error: "Kurven er tom" });
  if (!customer?.name || !customer?.email || !customer?.address) {
    return res.status(400).json({ error: "Navn, e-mail og adresse er paakraevet" });
  }

  const orderItems = [];
  let total = 0;
  for (const item of items) {
    const p = s.products.find((x) => x.id === item.product_id && x.page && x.status !== "killed");
    if (!p) return res.status(400).json({ error: `Produkt ${item.product_id} kan ikke koebes` });
    const qty = Math.max(1, Math.min(20, parseInt(item.qty, 10) || 1));
    orderItems.push({ product_id: p.id, name: p.name, qty, price: p.sale_price });
    total += p.sale_price * qty;
  }

  const order = {
    id: nextId(s.orders),
    items: orderItems,
    total,
    customer: { name: customer.name, email: customer.email, address: customer.address },
    payment_method: payment_method === "mobilepay" ? "mobilepay" : "kort",
    status: "afventer",
    test_mode: !stripe,
    at: new Date().toISOString(),
  };
  s.orders.push(order);
  save();

  if (!stripe) {
    finalizeOrder(order);
    return res.json({ ok: true, order_id: order.id, total, test_mode: true });
  }

  try {
    const baseUrl = process.env.PUBLIC_URL || `${req.protocol}://${req.get("host")}`;
    const session = await stripe.checkout.sessions.create({
      mode: "payment",
      line_items: orderItems.map((i) => ({
        price_data: {
          currency: "dkk",
          product_data: { name: i.name },
          unit_amount: i.price * 100,
        },
        quantity: i.qty,
      })),
      customer_email: order.customer.email,
      metadata: { order_id: String(order.id) },
      success_url: `${baseUrl}/shop#/tak/${order.id}`,
      cancel_url: `${baseUrl}/shop#/kurv`,
    });
    order.stripe_session = session.id;
    save();
    logActivity("shop", `Betaling startet for ordre #${order.id}: ${total} DKK fra ${customer.name}`);
    return res.json({ ok: true, order_id: order.id, total, url: session.url });
  } catch (err) {
    order.status = "refunderet";
    order.note = `Stripe-fejl: ${String(err.message || err)}`;
    save();
    return res.status(502).json({ error: `Betaling kunne ikke startes: ${String(err.message || err)}` });
  }
});

// Poll ventende Higgsfield-jobs og gem faerdige media-URL'er
app.post("/api/creatives/refresh", async (_req, res) => {
  try {
    res.json(await refreshPendingCreatives());
  } catch (err) {
    res.status(500).json({ error: String(err.message || err) });
  }
});

// Autopilot-loekke: koerer daglig review server-side naar intervallet er gaaet
const AUTOPILOT_CHECK_MS = 10 * 60 * 1000;
let autopilotRunning = false;
setInterval(async () => {
  const s = getState();
  if (!s.autopilot.enabled || !process.env.ANTHROPIC_API_KEY || autopilotRunning) return;
  const hoursSince = s.autopilot.lastRun
    ? (Date.now() - new Date(s.autopilot.lastRun).getTime()) / 3_600_000
    : Infinity;
  if (hoursSince < Math.max(1, s.autopilot.intervalHours - 2)) return;

  autopilotRunning = true;
  s.autopilot.lastRun = new Date().toISOString();
  save();
  logActivity("system", "Autopilot: koerer daglig review");
  try {
    await runAgent("ceo", DAILY_REVIEW_TASK, () => {});
  } catch (err) {
    logActivity("system", `Autopilot-fejl: ${String(err.message || err)}`);
  } finally {
    autopilotRunning = false;
  }
}, AUTOPILOT_CHECK_MS);

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
  console.log(`Dropshipping Agent Hub koerer paa http://localhost:${PORT}`);
  console.log(
    `Claude: ${process.env.ANTHROPIC_API_KEY ? "konfigureret" : "MANGLER (saet ANTHROPIC_API_KEY)"} | ` +
      `Higgsfield: ${higgsfieldMode()} | Stripe: ${stripe ? "live" : "testtilstand"}`
  );
});
