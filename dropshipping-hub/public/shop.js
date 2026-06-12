// Nordliv webshop - hash-routed SPA oven paa /api/shop/products.
// Kurven ligger i localStorage; checkout poster til /api/orders.
const VIEW = document.getElementById("view");
const EMOJIS = { "Hudpleje & velvære": "✨", "Hjem & organisering": "🌀", "Have & udeliv (sæson)": "🌞" };
let PRODUCTS = [];

const kr = (n) => `${Number(n).toLocaleString("da-DK")} kr.`;

function cart() {
  try {
    return JSON.parse(localStorage.getItem("nordliv_cart")) || {};
  } catch {
    return {};
  }
}
function saveCart(c) {
  localStorage.setItem("nordliv_cart", JSON.stringify(c));
  const count = Object.values(c).reduce((a, b) => a + b, 0);
  document.getElementById("cart-count").textContent = count;
}
function addToCart(id, qty = 1) {
  const c = cart();
  c[id] = (c[id] || 0) + qty;
  saveCart(c);
  location.hash = "#/kurv";
}

function esc(s) {
  const d = document.createElement("div");
  d.textContent = s ?? "";
  return d.innerHTML;
}

function thumb(p, big = false) {
  if (p.images?.length) return `<div class="thumb"><img src="${encodeURI(p.images[0])}" alt="${esc(p.name)}" /></div>`;
  return `<div class="thumb">${EMOJIS[p.niche] || "🛍"}</div>`;
}

// --- Views -------------------------------------------------------------------

function renderHome() {
  VIEW.innerHTML = `
    <section class="hero">
      <h1>Smarte produkter til hjem & velvære</h1>
      <p>Håndplukkede favoritter, der gør hverdagen lidt lettere – leveret til døren.</p>
    </section>
    <section class="grid">
      ${PRODUCTS.map(
        (p) => `
        <a class="product-card" href="#/produkt/${p.id}">
          ${thumb(p)}
          <div class="info">
            <span class="niche">${esc(p.niche)}</span>
            <h3>${esc(p.page.title)}</h3>
            <span class="price">${kr(p.price)}</span>
          </div>
        </a>`
      ).join("")}
    </section>
    ${PRODUCTS.length ? "" : `<p class="empty">Butikken er ved at blive fyldt op – kig forbi igen snart.</p>`}`;
}

function renderProduct(id) {
  const p = PRODUCTS.find((x) => x.id === id);
  if (!p) return renderHome();
  VIEW.innerHTML = `
    <a class="back-link" href="#/">← Tilbage til butikken</a>
    <section class="pdp">
      ${thumb(p, true)}
      <div>
        <span class="niche">${esc(p.niche)}</span>
        <h1>${esc(p.page.title)}</h1>
        <div class="price">${kr(p.price)}<span class="before">${kr(Math.round(p.price * 1.45))}</span></div>
        <ul class="usps">${p.page.usps.map((u) => `<li>${esc(u)}</li>`).join("")}</ul>
        <button class="btn-buy" id="buy">Læg i kurv – ${kr(p.price)}</button>
        <p class="stock-note">✓ På lager · sendes inden for 24 timer</p>
        <p class="desc">${esc(p.page.description)}</p>
        <div class="faq">
          <h2>Ofte stillede spørgsmål</h2>
          ${p.page.faq.map((f) => `<details><summary>${esc(f.q)}</summary><p>${esc(f.a)}</p></details>`).join("")}
        </div>
      </div>
    </section>`;
  document.getElementById("buy").addEventListener("click", () => addToCart(p.id));
}

function renderCart() {
  const c = cart();
  const rows = Object.entries(c)
    .map(([id, qty]) => ({ p: PRODUCTS.find((x) => x.id === Number(id)), qty }))
    .filter((r) => r.p);
  if (!rows.length) {
    VIEW.innerHTML = `<p class="empty">Din kurv er tom.<br/><br/><a class="back-link" href="#/">← Find noget godt i butikken</a></p>`;
    return;
  }
  const total = rows.reduce((sum, r) => sum + r.p.price * r.qty, 0);
  VIEW.innerHTML = `
    <a class="back-link" href="#/">← Køb mere</a>
    <h1>Din kurv</h1><br/>
    <table class="cart-table">
      ${rows
        .map(
          (r) => `<tr>
          <td><strong>${esc(r.p.name)}</strong></td>
          <td><input type="number" min="1" max="20" value="${r.qty}" class="qty" data-id="${r.p.id}" /></td>
          <td>${kr(r.p.price * r.qty)}</td>
          <td><button class="link-remove" data-remove="${r.p.id}">Fjern</button></td>
        </tr>`
        )
        .join("")}
    </table>
    <div class="cart-total">I alt: ${kr(total)} ${total >= 299 ? "· fri fragt 🎉" : ""}</div>
    <form class="checkout" id="checkout-form">
      <h2>Levering & betaling</h2>
      <label>Fulde navn</label><input name="name" required autocomplete="name" />
      <label>E-mail</label><input name="email" type="email" required autocomplete="email" />
      <label>Adresse (vej, nr., postnr., by)</label><input name="address" required autocomplete="street-address" />
      <label>Betaling</label>
      <div class="pay-options">
        <button type="button" class="pay-option selected" data-pay="kort">💳 Kort</button>
        <button type="button" class="pay-option" data-pay="mobilepay">📱 MobilePay</button>
      </div>
      <button type="submit" class="btn-buy">Gennemfør køb – ${kr(total)}</button>
      <p class="test-note">Testbutik: der trækkes ingen rigtige penge endnu.</p>
    </form>`;

  VIEW.querySelectorAll(".qty").forEach((input) =>
    input.addEventListener("change", () => {
      const c2 = cart();
      c2[input.dataset.id] = Math.max(1, Math.min(20, parseInt(input.value, 10) || 1));
      saveCart(c2);
      renderCart();
    })
  );
  VIEW.querySelectorAll("[data-remove]").forEach((btn) =>
    btn.addEventListener("click", () => {
      const c2 = cart();
      delete c2[btn.dataset.remove];
      saveCart(c2);
      renderCart();
    })
  );

  let payMethod = "kort";
  VIEW.querySelectorAll(".pay-option").forEach((btn) =>
    btn.addEventListener("click", () => {
      VIEW.querySelectorAll(".pay-option").forEach((b) => b.classList.remove("selected"));
      btn.classList.add("selected");
      payMethod = btn.dataset.pay;
    })
  );

  document.getElementById("checkout-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const form = new FormData(e.target);
    const res = await fetch("/api/orders", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        items: rows.map((r) => ({ product_id: r.p.id, qty: r.qty })),
        customer: { name: form.get("name"), email: form.get("email"), address: form.get("address") },
        payment_method: payMethod,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      alert(data.error || "Noget gik galt – prøv igen");
      return;
    }
    saveCart({});
    // Med Stripe sendes kunden til betalingssiden; ellers direkte til kvittering
    if (data.url) location.href = data.url;
    else location.hash = `#/tak/${data.order_id}`;
  });
}

function renderThanks(orderId) {
  VIEW.innerHTML = `
    <div class="confirmation">
      <div class="check">✅</div>
      <h1>Tak for din ordre!</h1>
      <p>Ordrenummer <strong>#${esc(String(orderId))}</strong> · du modtager en bekræftelse på e-mail.</p>
      <p>Vi pakker og sender inden for 24 timer.</p><br/>
      <a class="back-link" href="#/">← Tilbage til butikken</a>
    </div>`;
}

// --- Router ------------------------------------------------------------------

function route() {
  const hash = location.hash || "#/";
  const productMatch = hash.match(/^#\/produkt\/(\d+)/);
  const thanksMatch = hash.match(/^#\/tak\/(\d+)/);
  if (productMatch) renderProduct(Number(productMatch[1]));
  else if (thanksMatch) renderThanks(Number(thanksMatch[1]));
  else if (hash.startsWith("#/kurv")) renderCart();
  else renderHome();
  window.scrollTo(0, 0);
}

window.addEventListener("hashchange", route);

fetch("/api/shop/products")
  .then((r) => r.json())
  .then((products) => {
    PRODUCTS = products;
    saveCart(cart());
    route();
  });
