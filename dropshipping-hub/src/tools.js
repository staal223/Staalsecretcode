// Vaerktoejer som agenterne kan kalde. Hvert vaerktoej laeser/skriver i
// forretningens datalager eller kalder Higgsfield. Skemaerne gives til Claude;
// executeTool koerer det faktiske kald og returnerer resultatet til modellen.
import { getState, save, logActivity, nextId } from "./store.js";
import { createAdImage, createAdVideo, getJob } from "./higgsfield.js";

export const toolSchemas = [
  {
    name: "save_product",
    description:
      "Gem et nyt produkt i kataloget. Kald dette naar du har fundet et lovende dropshipping-produkt med research bag.",
    input_schema: {
      type: "object",
      properties: {
        name: { type: "string", description: "Produktnavn" },
        niche: { type: "string", description: "Niche/kategori" },
        supplier_price: { type: "number", description: "Indkoebspris i DKK" },
        sale_price: { type: "number", description: "Salgspris i DKK" },
        rationale: { type: "string", description: "Hvorfor produktet er lovende (data/trends)" },
      },
      required: ["name", "niche", "supplier_price", "sale_price", "rationale"],
    },
  },
  {
    name: "update_product_status",
    description: "Opdater status paa et produkt: testing, scaling, killed.",
    input_schema: {
      type: "object",
      properties: {
        product_id: { type: "integer" },
        status: { type: "string", enum: ["research", "testing", "scaling", "killed"] },
        reason: { type: "string", description: "Begrundelse for statusskiftet" },
      },
      required: ["product_id", "status"],
    },
  },
  {
    name: "create_campaign",
    description:
      "Opret en annonce-kampagne for et produkt. Kald dette FOER du genererer kreativer, saa kreativerne kan knyttes til kampagnen.",
    input_schema: {
      type: "object",
      properties: {
        product_id: { type: "integer" },
        platform: { type: "string", enum: ["tiktok", "meta", "youtube", "snapchat"] },
        hook: { type: "string", description: "Annoncens hook/vinkel paa dansk" },
        daily_budget: { type: "number", description: "Dagligt budget i DKK" },
      },
      required: ["product_id", "platform", "hook"],
    },
  },
  {
    name: "update_campaign_status",
    description: "Skift status paa en kampagne: kladde, aktiv, pauset eller stoppet.",
    input_schema: {
      type: "object",
      properties: {
        campaign_id: { type: "integer" },
        status: { type: "string", enum: ["kladde", "aktiv", "pauset", "stoppet"] },
        reason: { type: "string", description: "Begrundelse for statusskiftet" },
      },
      required: ["campaign_id", "status"],
    },
  },
  {
    name: "record_campaign_results",
    description:
      "Registrer nye resultater for en kampagne siden sidste registrering: annonce-forbrug, omsaetning og ordrer. " +
      "Tallene akkumuleres paa kampagnen, og de globale KPI'er (inkl. estimeret profit ud fra produktets indkoebspris) opdateres automatisk.",
    input_schema: {
      type: "object",
      properties: {
        campaign_id: { type: "integer" },
        spend: { type: "number", description: "Nyt annonce-forbrug i DKK" },
        revenue: { type: "number", description: "Ny omsaetning i DKK" },
        orders: { type: "integer", description: "Nye ordrer" },
      },
      required: ["campaign_id", "spend", "revenue", "orders"],
    },
  },
  {
    name: "generate_ad_image",
    description:
      "Generer et statisk annonce-billede via Higgsfield. Skriv en detaljeret engelsk billed-prompt med produkt, scene, lys og stil.",
    input_schema: {
      type: "object",
      properties: {
        campaign_id: { type: "integer" },
        prompt: { type: "string", description: "Detaljeret engelsk prompt til billedgenerering" },
        aspect_ratio: { type: "string", enum: ["9:16", "1:1", "16:9"], description: "Standard 9:16 til TikTok/Reels" },
      },
      required: ["campaign_id", "prompt"],
    },
  },
  {
    name: "generate_ad_video",
    description:
      "Generer en video-annonce (UGC-stil) via Higgsfield. Skriv en detaljeret engelsk video-prompt med scene, kamerabevaegelse og produkt i brug.",
    input_schema: {
      type: "object",
      properties: {
        campaign_id: { type: "integer" },
        prompt: { type: "string", description: "Detaljeret engelsk prompt til videogenerering" },
        duration: { type: "integer", description: "Laengde i sekunder, typisk 5-10" },
      },
      required: ["campaign_id", "prompt"],
    },
  },
  {
    name: "check_ad_job",
    description:
      "Tjek status paa et Higgsfield genererings-job (job_set_id fra generate_ad_image/video). Faerdige media-URL'er gemmes automatisk paa kreativet.",
    input_schema: {
      type: "object",
      properties: { job_set_id: { type: "string" } },
      required: ["job_set_id"],
    },
  },
  {
    name: "generate_product_page",
    description:
      "Skriv og udgiv produktsiden i webshoppen for et produkt. Skriv alt indhold paa dansk: " +
      "salgsstaerk titel, beskrivelse der maler billedet af produktet i brug, konkrete USP'er og en FAQ der fjerner koebs-tvivl. " +
      "Produktet bliver synligt i butikken naar siden er gemt (og status ikke er killed).",
    input_schema: {
      type: "object",
      properties: {
        product_id: { type: "integer" },
        title: { type: "string", description: "Salgsstaerk titel til produktsiden" },
        description: { type: "string", description: "2-4 afsnit produktbeskrivelse paa dansk" },
        usps: { type: "array", items: { type: "string" }, description: "3-5 konkrete salgsargumenter" },
        faq: {
          type: "array",
          items: {
            type: "object",
            properties: { q: { type: "string" }, a: { type: "string" } },
            required: ["q", "a"],
          },
          description: "2-4 spoergsmaal/svar der fjerner koebs-tvivl",
        },
      },
      required: ["product_id", "title", "description", "usps", "faq"],
    },
  },
  {
    name: "update_order_status",
    description: "Opdater status paa en kundeordre: ny, behandles, sendt, leveret eller refunderet.",
    input_schema: {
      type: "object",
      properties: {
        order_id: { type: "integer" },
        status: { type: "string", enum: ["ny", "behandles", "sendt", "leveret", "refunderet"] },
        note: { type: "string", description: "Valgfri note, fx track & trace eller aarsag" },
      },
      required: ["order_id", "status"],
    },
  },
  {
    name: "create_task",
    description: "Opret en opgave til en agent eller ejeren, saa intet bliver glemt.",
    input_schema: {
      type: "object",
      properties: {
        title: { type: "string" },
        assignee: {
          type: "string",
          enum: ["ceo", "research", "creative", "support", "pricing", "ejer"],
          description: "Hvem skal udfoere opgaven",
        },
        priority: { type: "string", enum: ["lav", "normal", "hoej"] },
      },
      required: ["title", "assignee"],
    },
  },
  {
    name: "complete_task",
    description: "Markér en opgave som udfoert.",
    input_schema: {
      type: "object",
      properties: { task_id: { type: "integer" } },
      required: ["task_id"],
    },
  },
  {
    name: "update_kpis",
    description:
      "Opdater forretningens KPI'er manuelt (kun de felter der aendres). Beloeb i DKK. " +
      "Brug record_campaign_results i stedet, naar tallene hoerer til en bestemt kampagne.",
    input_schema: {
      type: "object",
      properties: {
        revenue: { type: "number", description: "Total omsaetning" },
        orders: { type: "integer", description: "Antal ordrer" },
        profit: { type: "number", description: "Total profit" },
        adSpend: { type: "number", description: "Totalt annonce-forbrug" },
      },
    },
  },
  {
    name: "save_report",
    description:
      "Gem en rapport til ejeren (fx den daglige review). Skriv i markdown med overskrifter, tal og konkrete beslutninger.",
    input_schema: {
      type: "object",
      properties: {
        title: { type: "string", description: "Kort titel, fx 'Daglig review 11/06'" },
        content: { type: "string", description: "Rapportens indhold i markdown" },
      },
      required: ["title", "content"],
    },
  },
  {
    name: "add_lesson",
    description:
      "Gem en erfaring i forretningshjernen. Brug dette hver gang du laerer noget der skal huskes paa tvaers af sessioner (hvad virkede, hvad fejlede, og hvorfor).",
    input_schema: {
      type: "object",
      properties: {
        lesson: { type: "string", description: "Erfaringen, kort og konkret" },
        category: { type: "string", enum: ["produkt", "annoncer", "prissaetning", "kunder", "generelt"] },
      },
      required: ["lesson", "category"],
    },
  },
  {
    name: "update_strategy",
    description:
      "Omskriv forretningens overordnede strategi i forretningshjernen. Brug ved daglig review eller naar data viser at retningen skal aendres. Skriv hele den nye strategi, ikke kun aendringen.",
    input_schema: {
      type: "object",
      properties: {
        strategy: { type: "string", description: "Den fulde, opdaterede strategi paa dansk" },
        reason: { type: "string", description: "Hvorfor strategien aendres" },
      },
      required: ["strategy", "reason"],
    },
  },
];

// Find alle http(s)-URL'er i et vilkaarligt formet API-svar (defensivt,
// da Higgsfields svarform kan variere mellem modeller/versioner).
function extractUrls(value, found = []) {
  if (found.length >= 8) return found;
  if (typeof value === "string") {
    if (/^https?:\/\//.test(value)) found.push(value);
  } else if (Array.isArray(value)) {
    for (const v of value) extractUrls(v, found);
  } else if (value && typeof value === "object") {
    for (const v of Object.values(value)) extractUrls(v, found);
  }
  return found;
}

function findCreative(state, jobSetId) {
  for (const c of state.campaigns) {
    const creative = c.creatives.find((x) => x.job_set_id === jobSetId);
    if (creative) return creative;
  }
  return null;
}

export async function executeTool(agentKey, name, input) {
  const s = getState();
  switch (name) {
    case "save_product": {
      const product = {
        id: nextId(s.products),
        status: "research",
        createdAt: new Date().toISOString(),
        ...input,
      };
      s.products.push(product);
      save();
      logActivity(agentKey, `Nyt produkt gemt: ${product.name} (${product.niche})`);
      return { ok: true, product_id: product.id };
    }
    case "update_product_status": {
      const p = s.products.find((x) => x.id === input.product_id);
      if (!p) return { ok: false, error: `Produkt ${input.product_id} findes ikke` };
      p.status = input.status;
      save();
      logActivity(agentKey, `Produkt "${p.name}" -> ${input.status}${input.reason ? ` (${input.reason})` : ""}`);
      return { ok: true };
    }
    case "create_campaign": {
      const p = s.products.find((x) => x.id === input.product_id);
      if (!p) return { ok: false, error: `Produkt ${input.product_id} findes ikke` };
      const campaign = {
        id: nextId(s.campaigns),
        product_id: p.id,
        product_name: p.name,
        platform: input.platform,
        hook: input.hook,
        daily_budget: input.daily_budget ?? 100,
        status: "kladde",
        results: { spend: 0, revenue: 0, orders: 0 },
        creatives: [],
        createdAt: new Date().toISOString(),
      };
      s.campaigns.push(campaign);
      save();
      logActivity(agentKey, `Kampagne #${campaign.id} oprettet: ${p.name} paa ${input.platform}`);
      return { ok: true, campaign_id: campaign.id };
    }
    case "update_campaign_status": {
      const c = s.campaigns.find((x) => x.id === input.campaign_id);
      if (!c) return { ok: false, error: `Kampagne ${input.campaign_id} findes ikke` };
      c.status = input.status;
      save();
      logActivity(agentKey, `Kampagne #${c.id} (${c.product_name}) -> ${input.status}${input.reason ? ` (${input.reason})` : ""}`);
      return { ok: true };
    }
    case "record_campaign_results": {
      const c = s.campaigns.find((x) => x.id === input.campaign_id);
      if (!c) return { ok: false, error: `Kampagne ${input.campaign_id} findes ikke` };
      const p = s.products.find((x) => x.id === c.product_id);
      c.results = c.results || { spend: 0, revenue: 0, orders: 0 };
      c.results.spend += input.spend;
      c.results.revenue += input.revenue;
      c.results.orders += input.orders;
      const cogs = (p?.supplier_price ?? 0) * input.orders;
      s.kpis.revenue += input.revenue;
      s.kpis.adSpend += input.spend;
      s.kpis.orders += input.orders;
      s.kpis.profit += input.revenue - input.spend - cogs;
      save();
      const roas = c.results.spend > 0 ? (c.results.revenue / c.results.spend).toFixed(2) : "-";
      logActivity(
        agentKey,
        `Kampagne #${c.id}: +${input.revenue} DKK omsaetning, +${input.spend} DKK forbrug, +${input.orders} ordrer (ROAS ${roas})`
      );
      return { ok: true, campaign_results: c.results, roas, kpis: s.kpis };
    }
    case "generate_ad_image":
    case "generate_ad_video": {
      const c = s.campaigns.find((x) => x.id === input.campaign_id);
      if (!c) return { ok: false, error: `Kampagne ${input.campaign_id} findes ikke` };
      const isVideo = name === "generate_ad_video";
      const job = isVideo
        ? await createAdVideo({ prompt: input.prompt, duration: input.duration ?? 5 })
        : await createAdImage({ prompt: input.prompt, aspect_ratio: input.aspect_ratio ?? "9:16" });
      c.creatives.push({
        type: isVideo ? "video" : "billede",
        prompt: input.prompt,
        job_set_id: job.job_set_id ?? job.id ?? null,
        status: job.simulated ? "completed" : "pending",
        urls: [],
        simulated: Boolean(job.simulated),
        createdAt: new Date().toISOString(),
      });
      save();
      logActivity(agentKey, `Higgsfield ${isVideo ? "video" : "billede"} bestilt til kampagne #${c.id}${job.simulated ? " (simuleret)" : ""}`);
      return { ok: true, ...job };
    }
    case "check_ad_job": {
      const job = await getJob(input.job_set_id);
      const creative = findCreative(s, input.job_set_id);
      if (creative) {
        creative.status = job.status ?? creative.status;
        const urls = extractUrls(job);
        if (urls.length) creative.urls = urls;
        save();
      }
      return job;
    }
    case "generate_product_page": {
      const p = s.products.find((x) => x.id === input.product_id);
      if (!p) return { ok: false, error: `Produkt ${input.product_id} findes ikke` };
      p.page = { title: input.title, description: input.description, usps: input.usps, faq: input.faq };
      save();
      logActivity(agentKey, `Produktside udgivet: ${p.name}`);
      return { ok: true, shop_url: `/shop#/produkt/${p.id}` };
    }
    case "update_order_status": {
      const o = s.orders.find((x) => x.id === input.order_id);
      if (!o) return { ok: false, error: `Ordre ${input.order_id} findes ikke` };
      o.status = input.status;
      if (input.note) o.note = input.note;
      save();
      logActivity(agentKey, `Ordre #${o.id} -> ${input.status}${input.note ? ` (${input.note})` : ""}`);
      return { ok: true };
    }
    case "create_task": {
      const task = {
        id: nextId(s.tasks),
        title: input.title,
        assignee: input.assignee,
        priority: input.priority ?? "normal",
        done: false,
        createdAt: new Date().toISOString(),
      };
      s.tasks.push(task);
      save();
      logActivity(agentKey, `Opgave oprettet til ${task.assignee}: ${task.title}`);
      return { ok: true, task_id: task.id };
    }
    case "complete_task": {
      const t = s.tasks.find((x) => x.id === input.task_id);
      if (!t) return { ok: false, error: `Opgave ${input.task_id} findes ikke` };
      t.done = true;
      save();
      logActivity(agentKey, `Opgave udfoert: ${t.title}`);
      return { ok: true };
    }
    case "update_kpis": {
      Object.assign(s.kpis, input);
      save();
      logActivity(agentKey, `KPI'er opdateret: ${JSON.stringify(input)}`);
      return { ok: true, kpis: s.kpis };
    }
    case "save_report": {
      const report = {
        id: nextId(s.reports),
        title: input.title,
        content: input.content,
        agent: agentKey,
        at: new Date().toISOString(),
      };
      s.reports.unshift(report);
      s.reports = s.reports.slice(0, 50);
      save();
      logActivity(agentKey, `Rapport gemt: ${report.title}`);
      return { ok: true, report_id: report.id };
    }
    case "add_lesson": {
      s.memory.lessons.push({ lesson: input.lesson, category: input.category, at: new Date().toISOString() });
      s.memory.updatedAt = new Date().toISOString();
      save();
      logActivity(agentKey, `Ny erfaring (${input.category}): ${input.lesson}`);
      return { ok: true };
    }
    case "update_strategy": {
      s.memory.decisions.push({
        at: new Date().toISOString(),
        previous: s.memory.strategy,
        reason: input.reason,
      });
      s.memory.strategy = input.strategy;
      s.memory.version += 1;
      s.memory.updatedAt = new Date().toISOString();
      save();
      logActivity(agentKey, `Strategi opdateret til v${s.memory.version}: ${input.reason}`);
      return { ok: true, version: s.memory.version };
    }
    default:
      return { ok: false, error: `Ukendt vaerktoej: ${name}` };
  }
}

// Poller alle ventende (ikke-simulerede) Higgsfield-jobs og opdaterer kreativerne.
export async function refreshPendingCreatives() {
  const s = getState();
  let updated = 0;
  for (const c of s.campaigns) {
    for (const creative of c.creatives) {
      if (creative.simulated || !creative.job_set_id || creative.status === "completed") continue;
      try {
        const job = await getJob(creative.job_set_id);
        creative.status = job.status ?? creative.status;
        const urls = extractUrls(job);
        if (urls.length) creative.urls = urls;
        updated++;
      } catch (err) {
        creative.lastError = String(err.message || err);
      }
    }
  }
  if (updated) save();
  return { updated };
}
