# ⚡ Dropshipping Agent Hub

En komplet AI agent-fabrik til din dropshipping-webshop: **Claude er hele forretningen** (strategi, research, kundeservice, prissætning) og **Higgsfield laver annoncerne** (AI-genererede billeder og videoer). Det hele styres fra ét dashboard.

## Sådan virker det

```
Dashboard (browser)
   │  opgaver + live streaming (SSE)
   ▼
Express server ── orchestrator (Claude Opus 4.8, adaptiv tænkning, tool-use loop)
   │                    │
   │                    ├── web-søgning (server-side tool)
   │                    ├── forretningsværktøjer (produkter, kampagner, opgaver, KPI'er)
   │                    └── Higgsfield (annonce-billeder + videoer)
   ▼
Forretningshjerne (data/store.json)
   strategi · erfaringer · beslutningshistorik  →  forretningen udvikler sig over tid
```

### Agenterne

| Agent | Rolle |
|---|---|
| 🧠 **CEO / Forretningshjerne** | Lægger strategi, kører daglig review, uddelegerer, opdaterer hjernen |
| 🔎 **Produkt Research** | Finder vinderprodukter via web-søgning og dokumenterer hvorfor |
| 🎬 **Annonce Kreativ** | Skriver hooks og genererer kreativer via Higgsfield |
| 💬 **Kundeservice** | Kundesvar efter dansk forbrugerlovgivning |
| 📈 **Pris & Profit** | Marginer, budgetter, dræb-eller-skalér beslutninger |

### Forretningen udvikler sig over tid

Alle agenter får **forretningshjernen** injiceret i deres kontekst: nuværende strategi, de seneste erfaringer, produkter, kampagner og KPI'er. Agenterne gemmer nye erfaringer med `add_lesson` og CEO'en omskriver strategien med `update_strategy`, når data peger på det. Hver strategiændring versioneres med begrundelse, så du kan følge forretningens udvikling.

Tryk **"Kør daglig review"** én gang om dagen — så gennemgår CEO'en hele forretningen, dræber/skalerer og opdaterer hjernen. Eller slå **🤖 Autopilot** til, så kører reviewet automatisk hvert døgn, mens serveren er oppe — resultatet lander i aktivitetslog og rapporter.

### Fabrik 2.0-features

- **💬 Chat med forretningen** — flersamtale med CEO'en med hukommelse; den kan bruge alle værktøjer undervejs
- **🏭 Kør fabrikken** — hele produktrejsen i én kørsel: research finder et produkt → kreativ bygger kampagne + Higgsfield-kreativer → pris-agenten tjekker marginen → CEO'en opsummerer
- **Kampagne-økonomi** — registrér forbrug/omsætning/ordrer pr. kampagne (`record_campaign_results`); ROAS pr. kampagne og globale KPI'er inkl. estimeret profit beregnes automatisk
- **Kreativ-galleri** — "↻ Kreativer" poller Higgsfield-jobs og viser links til færdige billeder/videoer
- **📊 Rapporter** — daglige reviews gemmes som læsbare rapporter med historik
- **Prompt-caching** — agenternes systemprompts caches, så gentagne kørsler er billigere

### 🛒 Webshoppen (Nordliv.dk)

Hub'en serverer nu også selve butikken på **`/shop`** — mobile-first, dansk, med kurv og checkout (kort/MobilePay i testtilstand):

- Produkter bliver synlige i butikken, når de har en produktside (`generate_product_page`-værktøjet — Claude skriver titel, beskrivelse, USP'er og FAQ) og ikke er dræbt
- Færdige Higgsfield-billeder fra produktets kampagner bruges automatisk som produktfotos
- Ordrer lander direkte i hub'en: KPI'er og profit opdateres automatisk, og der oprettes en fulfilment-opgave til ejeren
- Support-agenten kan se ordrerne og opdatere status (`update_order_status`)

**Startpakke:** Første gang serveren starter, indlæses `data/seed.json` — 4 research-baserede testprodukter (GlowPeel Serum, SpinSpice Krydderikarrusel, MandalaGlow Solcellelampe, FaceEase Massagesæt) med færdige produktsider, research-rapporten med kilder og benchmarks, 5 erfaringer og strategi v2 med dræb/skalér-regler.

### 📱 iPhone-appen

Hele hub'en findes også som iPhone-app på **`/app`** — bygget som en rigtig iOS-app (PWA): tab-bar i bunden, store sidetitler, safe areas, app-ikon og offline-skal via service worker.

**Installér på din iPhone:** Åbn `http://<server-adresse>/app` i Safari → tryk **Del** → **Føj til hjemmeskærm**. Appen åbner derefter i fuld skærm med eget ikon, helt som en app fra App Store.

Faner: **Hjem** (KPI'er, daglig review, fabrik, autopilot, aktivitet) · **Chat** (CEO med hukommelse) · **Agenter** (kør agenter med live-konsol) · **Butik** (ordrer, produkter, kampagner + link til webshoppen) · **Hjerne** (strategi, erfaringer, rapporter).

## Kom i gang

```bash
cd dropshipping-hub
npm install
cp .env.example .env   # indsæt din ANTHROPIC_API_KEY (og evt. Higgsfield-nøgler)
npm start              # åbn http://localhost:3000
```

- **`ANTHROPIC_API_KEY`** er krævet — det er hjernen i alt.
- **Higgsfield** er valgfri: uden nøgler kører kreativ-generering i *simuleret tilstand* (prompts og kampagner gemmes stadig, så du kan se hele flowet). Hent nøgler på [platform.higgsfield.ai](https://platform.higgsfield.ai) og justér evt. endpoints i `src/higgsfield.js`, hvis Higgsfields API har ændret sig.

## Prøv det

1. Vælg **🔎 Produkt Research** og skriv: *"Find 3 trending produkter til hjemmetræning med god margen"*
2. Vælg **🎬 Annonce Kreativ** og skriv: *"Lav en TikTok-kampagne med video til produkt #1"*
3. Tryk **Kør daglig review** og se CEO'en samle trådene og opdatere strategien

## Struktur

```
dropshipping-hub/
├── server.js            # Express + SSE-streaming af agent-kørsler
├── src/
│   ├── agents.js        # Agent-roster og systemprompts
│   ├── orchestrator.js  # Claude tool-use loop (Opus 4.8, adaptiv tænkning)
│   ├── tools.js         # Forretningsværktøjer + Higgsfield-værktøjer
│   ├── higgsfield.js    # Higgsfield API-klient (med simuleret fallback)
│   └── store.js         # Persistent forretningshjerne (JSON)
├── public/              # Dashboard (HTML/CSS/JS, dansk)
└── data/store.json      # Genereres automatisk (gitignored)
```
