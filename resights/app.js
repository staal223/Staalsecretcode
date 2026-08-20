/* Simpel Resights-klon: hash-router + søgning i mock-data. */

const view = document.getElementById("view");

const kr = n => n == null ? "–" : n.toLocaleString("da-DK") + " kr.";
const mio = n => n == null ? "–" : (n / 1e6).toLocaleString("da-DK", { maximumFractionDigits: 1 }) + " mio. kr.";
const m2 = n => n.toLocaleString("da-DK") + " m²";
const dkDate = s => new Date(s).toLocaleDateString("da-DK", { day: "numeric", month: "long", year: "numeric" });
const esc = s => String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

/* ---------- Søgning ---------- */
function search(query, filters = {}) {
  const q = query.trim().toLowerCase();
  return PROPERTIES.filter(p => {
    const haystack = [p.address, p.zip, p.city, p.municipality, p.bfe, p.matrikel, p.owner, p.ownerCvr, p.type]
      .filter(Boolean).join(" ").toLowerCase();
    if (q && !haystack.includes(q)) return false;
    if (filters.type && p.type !== filters.type) return false;
    if (filters.city && p.municipality !== filters.city) return false;
    return true;
  });
}

/* ---------- Sider ---------- */
function homePage() {
  return `
  <section class="hero">
    <h1>Danmarks ejendomsdata samlet ét sted</h1>
    <p class="lead">Søg på adresse, matrikel, BFE-nummer, ejer eller CVR og få bygningsdata, ejerforhold, handelshistorik og vurderinger i ét overblik.</p>
    <form class="searchbox" onsubmit="return goSearch(event)">
      <input name="q" placeholder="Søg på adresse, matrikel, ejer eller CVR…" aria-label="Søg">
      <button class="btn btn-primary" type="submit">Søg</button>
    </form>
    <div class="chips">
      ${["Kongens Nytorv", "Aarhus", "Kontorejendom", "Brygge Residential"]
        .map(c => `<button class="chip" onclick="quickSearch('${c}')">${c}</button>`).join("")}
    </div>
    <div class="stats">
      <div class="stat"><b>2,4 mio.</b><span>ejendomme</span></div>
      <div class="stat"><b>1,1 mio.</b><span>handler</span></div>
      <div class="stat"><b>98</b><span>kommuner</span></div>
      <div class="stat"><b>12</b><span>datakilder</span></div>
    </div>
  </section>

  <section class="section">
    <div class="section-head">
      <h2>Alt om en ejendom på ét opslag</h2>
      <p>Vi samler data fra offentlige registre, så du slipper for at hoppe mellem BBR, Tingbogen og vurderingsportalen.</p>
    </div>
    <div class="grid-3">
      <div class="card"><div class="icon">🏢</div><h3>Bygnings- og grunddata</h3><p>Areal, opførelsesår, anvendelse, etager, enheder og energimærke direkte fra BBR.</p></div>
      <div class="card"><div class="icon">👥</div><h3>Ejerforhold</h3><p>Se hvem der ejer ejendommen, om det er selskab eller person, og find alle ejendomme bag et CVR-nummer.</p></div>
      <div class="card"><div class="icon">📈</div><h3>Handler og vurderinger</h3><p>Fuld handelshistorik med priser, handelstype og køber samt seneste offentlige vurdering.</p></div>
      <div class="card"><div class="icon">🗺️</div><h3>Kort og matrikel</h3><p>Placering, matrikelnummer og grundareal for hver enkelt ejendom.</p></div>
      <div class="card"><div class="icon">🔎</div><h3>Fritekstsøgning</h3><p>Én søgefelt til adresse, matrikel, BFE, ejer og CVR — uden at vælge kategori først.</p></div>
      <div class="card"><div class="icon">📊</div><h3>Markedsoverblik</h3><p>Sammenlign kvadratmeterpriser og handelsaktivitet på tværs af kommuner.</p></div>
    </div>
  </section>`;
}

function searchPage(params) {
  const q = params.get("q") || "";
  const filters = { type: params.get("type") || "", city: params.get("city") || "" };
  const results = search(q, filters);
  const types = [...new Set(PROPERTIES.map(p => p.type))].sort();
  const cities = [...new Set(PROPERTIES.map(p => p.municipality))].sort();

  return `
  <div class="search-page">
    <h1>Ejendomssøgning</h1>
    <form class="search-bar" onsubmit="return goSearch(event)">
      <input name="q" value="${esc(q)}" placeholder="Adresse, matrikel, BFE, ejer eller CVR…" aria-label="Søg">
      <button class="btn btn-primary" type="submit">Søg</button>
    </form>
    <div class="filters">
      <select onchange="setFilter('type', this.value)" aria-label="Ejendomstype">
        <option value="">Alle ejendomstyper</option>
        ${types.map(t => `<option ${t === filters.type ? "selected" : ""}>${t}</option>`).join("")}
      </select>
      <select onchange="setFilter('city', this.value)" aria-label="Kommune">
        <option value="">Alle kommuner</option>
        ${cities.map(c => `<option ${c === filters.city ? "selected" : ""}>${c}</option>`).join("")}
      </select>
    </div>
    <p class="result-count">${results.length} ${results.length === 1 ? "ejendom" : "ejendomme"} fundet${q ? ` for “${esc(q)}”` : ""}</p>
    ${results.length ? `<div class="result-list">${results.map(resultRow).join("")}</div>`
      : `<div class="empty">Ingen ejendomme matcher søgningen. Prøv fx “Kongens Nytorv”, “Aarhus” eller et CVR-nummer.</div>`}
  </div>`;
}

function resultRow(p) {
  return `
  <article class="result" onclick="location.hash='#/ejendom/${p.id}'">
    <div>
      <h3>${esc(p.address)}, ${p.zip} ${esc(p.city)}</h3>
      <div class="meta">
        <span class="tag blue">${esc(p.type)}</span>
        <span class="tag">BFE ${p.bfe}</span>
        <span class="tag">${m2(p.area)}</span>
        <span class="tag">Opført ${p.built}</span>
      </div>
      <div class="meta" style="margin-top:6px">Ejer: ${esc(p.owner)}${p.ownerCvr ? ` · CVR ${p.ownerCvr}` : ""}</div>
    </div>
    <div class="price">${mio(p.valuation)}<span>offentlig vurdering</span></div>
  </article>`;
}

function propertyPage(id) {
  const p = PROPERTIES.find(x => x.id === id);
  if (!p) return `<div class="search-page"><div class="empty">Ejendommen blev ikke fundet. <a href="#/search">Tilbage til søgning</a></div></div>`;
  const sqmPrice = Math.round(p.lastTradePrice / p.area);

  return `
  <section class="prop-head">
    <div class="prop-head-inner">
      <a class="back" href="#/search">← Tilbage til søgning</a>
      <h1>${esc(p.address)}</h1>
      <p>${p.zip} ${esc(p.city)} · ${esc(p.municipality)} Kommune · BFE ${p.bfe} · Matr.nr. ${esc(p.matrikel)}</p>
      <div class="kpis">
        <div class="kpi"><b>${mio(p.valuation)}</b><span>Offentlig vurdering</span></div>
        <div class="kpi"><b>${mio(p.lastTradePrice)}</b><span>Seneste handel (${new Date(p.lastTradeDate).getFullYear()})</span></div>
        <div class="kpi"><b>${kr(sqmPrice)}</b><span>Pris pr. m² ved handel</span></div>
        <div class="kpi"><b>${m2(p.area)}</b><span>Bygningsareal</span></div>
      </div>
    </div>
  </section>

  <div class="search-page">
    <div class="two-col">
      <div>
        <h2>Handelshistorik</h2>
        <table>
          <thead><tr><th>Dato</th><th>Køber</th><th>Type</th><th class="num">Pris</th></tr></thead>
          <tbody>
            ${p.trades.map(t => `<tr>
              <td>${dkDate(t.date)}</td>
              <td>${esc(t.buyer)}</td>
              <td>${esc(t.type)}</td>
              <td class="num">${kr(t.price)}</td>
            </tr>`).join("")}
          </tbody>
        </table>

        <h2 style="margin-top:36px">Lejere og anvendelse</h2>
        ${p.tenants.length ? `<table>
          <thead><tr><th>Lejemål</th><th>Placering</th><th class="num">Areal</th></tr></thead>
          <tbody>${p.tenants.map(t => `<tr><td>${esc(t.name)}</td><td>${esc(t.floor)}</td><td class="num">${m2(t.area)}</td></tr>`).join("")}</tbody>
        </table>` : `<p class="muted">Ingen registrerede erhvervslejemål — ejendommen anvendes til ${p.usage.toLowerCase()}.</p>`}
      </div>

      <aside>
        <div class="card">
          <h3>Ejerforhold</h3>
          <dl class="facts" style="grid-template-columns:1fr">
            <div><dt>Ejer</dt><dd>${esc(p.owner)}</dd></div>
            <div><dt>Ejertype</dt><dd>${esc(p.ownerType)}</dd></div>
            <div><dt>CVR</dt><dd>${p.ownerCvr || "–"}</dd></div>
            <div><dt>Overtaget</dt><dd>${dkDate(p.lastTradeDate)}</dd></div>
          </dl>
          <p style="margin-top:14px"><a href="#/search?q=${encodeURIComponent(p.owner)}">Se alle ejendomme for ejeren →</a></p>
        </div>

        <div class="card" style="margin-top:20px">
          <h3>Bygningsdata (BBR)</h3>
          <dl class="facts">
            <div><dt>Ejendomstype</dt><dd>${esc(p.type)}</dd></div>
            <div><dt>Anvendelse</dt><dd>${esc(p.usage)}</dd></div>
            <div><dt>Opført</dt><dd>${p.built}</dd></div>
            <div><dt>Ombygget</dt><dd>${p.renovated || "–"}</dd></div>
            <div><dt>Bygningsareal</dt><dd>${m2(p.area)}</dd></div>
            <div><dt>Grundareal</dt><dd>${m2(p.landArea)}</dd></div>
            <div><dt>Enheder</dt><dd>${p.units}</dd></div>
            <div><dt>Etager</dt><dd>${p.floors}</dd></div>
            <div><dt>Energimærke</dt><dd>${p.energy}</dd></div>
            <div><dt>Matrikel</dt><dd>${esc(p.matrikel)}</dd></div>
          </dl>
        </div>

        <div class="card" style="margin-top:20px">
          <h3>Placering</h3>
          <div class="map"><span class="pin"></span><span class="coords">${p.lat.toFixed(4)}° N, ${p.lng.toFixed(4)}° Ø</span></div>
        </div>
      </aside>
    </div>
  </div>`;
}

function marketPage() {
  const byMuni = {};
  PROPERTIES.forEach(p => {
    const k = p.municipality;
    byMuni[k] = byMuni[k] || { sum: 0, area: 0, count: 0 };
    byMuni[k].sum += p.lastTradePrice;
    byMuni[k].area += p.area;
    byMuni[k].count++;
  });
  const rows = Object.entries(byMuni)
    .map(([name, v]) => ({ name, sqm: Math.round(v.sum / v.area), count: v.count }))
    .sort((a, b) => b.sqm - a.sqm);
  const max = rows[0].sqm;

  return `
  <div class="search-page">
    <h1>Markedsdata</h1>
    <p class="muted">Gennemsnitlig handelspris pr. m² beregnet på seneste handel i datasættet.</p>
    <div class="card" style="margin-top:24px">
      <div class="bars">
        ${rows.map(r => `
        <div class="bar-row">
          <span>${esc(r.name)}</span>
          <span class="bar"><i style="width:${Math.round(r.sqm / max * 100)}%"></i></span>
          <span class="num">${kr(r.sqm)}/m²</span>
        </div>`).join("")}
      </div>
    </div>

    <h2 style="margin-top:40px">Seneste handler</h2>
    <table>
      <thead><tr><th>Dato</th><th>Ejendom</th><th>Køber</th><th class="num">Pris</th></tr></thead>
      <tbody>
        ${PROPERTIES.slice().sort((a, b) => b.lastTradeDate.localeCompare(a.lastTradeDate)).map(p => `
        <tr onclick="location.hash='#/ejendom/${p.id}'" style="cursor:pointer">
          <td>${dkDate(p.lastTradeDate)}</td>
          <td>${esc(p.address)}, ${esc(p.city)}</td>
          <td>${esc(p.owner)}</td>
          <td class="num">${kr(p.lastTradePrice)}</td>
        </tr>`).join("")}
      </tbody>
    </table>
  </div>`;
}

function pricingPage() {
  const plans = [
    { name: "Basis", price: "0 kr.", period: "for altid", features: ["Søgning på adresse og matrikel", "Grundlæggende BBR-data", "5 opslag pr. måned"], cta: "Kom i gang", featured: false },
    { name: "Professionel", price: "995 kr.", period: "pr. bruger/måned", features: ["Ubegrænsede opslag", "Ejerforhold og CVR-søgning", "Fuld handelshistorik", "Markedsdata og eksport"], cta: "Prøv 14 dage gratis", featured: true },
    { name: "Enterprise", price: "Kontakt os", period: "skræddersyet", features: ["API-adgang", "Egne datalag og porteføljer", "SSO og teamstyring", "Dedikeret kundeansvarlig"], cta: "Book demo", featured: false }
  ];
  return `
  <div class="search-page">
    <div class="section-head">
      <h1>Priser</h1>
      <p>Vælg den plan der passer til, hvor meget ejendomsdata du arbejder med.</p>
    </div>
    <div class="price-grid">
      ${plans.map(pl => `
      <div class="price-card ${pl.featured ? "featured" : ""}">
        ${pl.featured ? '<span class="tag green">Mest valgte</span>' : ""}
        <h3>${pl.name}</h3>
        <div class="amount">${pl.price}</div>
        <div class="muted">${pl.period}</div>
        <ul>${pl.features.map(f => `<li>${f}</li>`).join("")}</ul>
        <a class="btn ${pl.featured ? "btn-primary" : "btn-ghost"}" href="#/search">${pl.cta}</a>
      </div>`).join("")}
    </div>
  </div>`;
}

/* ---------- Router ---------- */
function router() {
  const raw = location.hash.slice(2);
  const [path, queryString] = raw.split("?");
  const params = new URLSearchParams(queryString || "");
  const segments = path.split("/").filter(Boolean);

  let html;
  if (segments[0] === "search") html = searchPage(params);
  else if (segments[0] === "ejendom") html = propertyPage(segments[1]);
  else if (segments[0] === "market") html = marketPage();
  else if (segments[0] === "pricing") html = pricingPage();
  else html = homePage();

  view.innerHTML = html;
  window.scrollTo(0, 0);
}

/* ---------- Handlers brugt fra markup ---------- */
function goSearch(event) {
  event.preventDefault();
  const target = "#/search?q=" + encodeURIComponent(event.target.q.value);
  if (location.hash === target) router(); else location.hash = target;
  return false;
}

function quickSearch(q) {
  location.hash = "#/search?q=" + encodeURIComponent(q);
}

function setFilter(key, value) {
  const [, queryString] = location.hash.slice(2).split("?");
  const params = new URLSearchParams(queryString || "");
  value ? params.set(key, value) : params.delete(key);
  location.hash = "#/search?" + params.toString();
}

window.addEventListener("hashchange", router);
router();
