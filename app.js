
// MAVORA demo storefront. The publishable key is intended for browser use;
// never put a Supabase secret/service_role key in this file.
const SUPABASE_URL = "https://gzlqajamlqihwfuwbgxs.supabase.co";
const SUPABASE_PUBLISHABLE_KEY = "sb_publishable_DNklfdruLk-Rdo0XpkT_8Q_6bCbCt54";

const { createClient } = window.supabase;
const db = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY);

const $ = id => document.getElementById(id);
const productGrid = $("product-grid"), categoriesEl = $("categories"), notice = $("notice");
const cartDrawer = $("cart-drawer"), overlay = $("overlay"), cartItemsEl = $("cart-items");
const cartCountEl = $("cart-count"), drawerCountEl = $("drawer-count"), cartTotalEl = $("cart-total");
const checkoutOpen = $("checkout-open"), checkoutDialog = $("checkout-dialog"), successDialog = $("success-dialog");
const CART_KEY = "mavora-cart";

let products = [], categories = [], cart = [];
let activeCategory = "all", query = "", sortBy = "name";

const money = value => `EGP ${Number(value).toLocaleString("en-EG", {minimumFractionDigits:2, maximumFractionDigits:2})}`;
const escapeHtml = value => String(value).replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const photoFor = id => `assets/photos/${encodeURIComponent(id)}.jpg`;
const svgFor = id => `assets/products/${encodeURIComponent(id)}.svg`;
const imgTag = (id, cls, alt) => `<img class="${cls}" src="${photoFor(id)}" onerror="this.onerror=function(){this.style.visibility='hidden'};this.src='${svgFor(id)}'" alt="${alt}" loading="lazy" width="320" height="320">`;
const findProduct = id => products.find(p => p.product_id === id);

function toast(message) {
  const el = document.createElement("div");
  el.className = "toast";
  el.textContent = message;
  $("toast").appendChild(el);
  setTimeout(() => el.remove(), 2600);
}

function saveCart() {
  try {
    localStorage.setItem(CART_KEY, JSON.stringify(cart));
  } catch (e) {}
}

function restoreCart() {
  try {
    const saved = JSON.parse(localStorage.getItem(CART_KEY) || "[]");
    cart = saved.map(i => ({product_id: i.product_id, product: findProduct(i.product_id)}))
      .filter(i => i.product && i.product.stock_quantity > 0)
      .map((i, n) => ({
        product_id: i.product_id,
        quantity: Math.min(
          Math.max(1, Number(saved[n]?.quantity) || 1),
          i.product.stock_quantity
        )
      }));
  } catch (e) {
    cart = [];
  }
}

function showSkeletons() {
  productGrid.innerHTML = Array(6).fill(
    '<div class="product-card skeleton"><div class="product-visual"></div><div class="line"></div><div class="line short"></div></div>'
  ).join("");
}

async function loadStore() {
  if (!products.length) showSkeletons();
  notice.hidden = true;

  const [categoryResult, productResult] = await Promise.all([
    db.from("categories")
      .select("category_id, category_name")
      .order("category_name"),

    db.from("products")
      .select("product_id, category_id, product_name, price_egp, is_active, inventory(stock_quantity)")
      .eq("is_active", true)
      .order("product_name")
  ]);

  if (categoryResult.error || productResult.error) {
    console.error(categoryResult.error || productResult.error);
    productGrid.innerHTML = "";
    notice.hidden = false;
    notice.textContent = "We could not load the products. Please refresh the page in a moment.";
    $("product-count").textContent = "";
    return;
  }

  categories = categoryResult.data || [];

  products = (productResult.data || []).map(p => ({
    ...p,
    stock_quantity: Array.isArray(p.inventory)
      ? (p.inventory[0]?.stock_quantity ?? 0)
      : (p.inventory?.stock_quantity ?? 0)
  }));

  if (!cart.length) restoreCart();

  renderCategories();
  renderProducts();
  renderCart();
}

function setCategory(id) {
  activeCategory = id;
  renderCategories();
  renderProducts();
}

function renderCategories() {
  const countIn = id => products.filter(p => p.category_id === id).length;

  const chip = (id, label, n) =>
    `<button class="category-chip ${activeCategory === id ? "active" : ""}" data-category="${escapeHtml(id)}"><span>${escapeHtml(label)}</span><span>${n}</span></button>`;

  categoriesEl.innerHTML =
    chip("all", "All products", products.length) +
    categories.map(c => chip(c.category_id, c.category_name, countIn(c.category_id))).join("");

  categoriesEl.querySelectorAll("button").forEach(b =>
    b.addEventListener("click", () => setCategory(b.dataset.category))
  );

  $("category-tiles").innerHTML = categories.map(c => {
    const first = products.find(p => p.category_id === c.category_id);
    if (!first) return "";

    return `<button class="tile" data-tile="${escapeHtml(c.category_id)}">
      ${imgTag(first.product_id, "", "")}
      <span><strong>${escapeHtml(c.category_name)}</strong><small>${countIn(c.category_id)} products</small></span>
    </button>`;
  }).join("");

  $("category-tiles").querySelectorAll("[data-tile]").forEach(b =>
    b.addEventListener("click", () => {
      setCategory(b.dataset.tile);
      $("shop").scrollIntoView({behavior: "smooth"});
    })
  );
}

function renderProducts() {
  const q = query.trim().toLowerCase();

  const visible = products
    .filter(p =>
      (activeCategory === "all" || p.category_id === activeCategory) &&
      (!q || p.product_name.toLowerCase().includes(q))
    )
    .sort((a, b) =>
      sortBy === "price-asc" ? a.price_egp - b.price_egp :
      sortBy === "price-desc" ? b.price_egp - a.price_egp :
      a.product_name.localeCompare(b.product_name)
    );

  $("product-count").textContent =
    visible.length === products.length
      ? `${products.length} products`
      : `${visible.length} of ${products.length} products`;

  if (!visible.length) {
    productGrid.innerHTML =
      '<p class="empty-state">No products match your search. Try another word or category.</p>';
    return;
  }

  productGrid.innerHTML = visible.map(p => {
    const category =
      categories.find(c => c.category_id === p.category_id)?.category_name || "Collection";

    const stock = Number(p.stock_quantity || 0);

    const tag = stock <= 0
      ? '<span class="stock-tag out">Sold out</span>'
      : stock <= 5
        ? `<span class="stock-tag">Only ${stock} left</span>`
        : "";

    return `<article class="product-card">
      <div class="product-visual">
        ${tag}
        ${imgTag(p.product_id, "product-image", escapeHtml(p.product_name))}
      </div>
      <div class="product-info">
        <span class="product-category">${escapeHtml(category)}</span>
        <h3 class="product-name">${escapeHtml(p.product_name)}</h3>
        <div class="product-foot">
          <span class="product-price">${money(p.price_egp)}</span>
          <button class="add-button" data-add="${escapeHtml(p.product_id)}" ${stock <= 0 ? "disabled" : ""}>
            ${stock > 0 ? "Add to bag" : "Sold out"}
          </button>
        </div>
      </div>
    </article>`;
  }).join("");

  productGrid.querySelectorAll("[data-add]").forEach(button =>
    button.addEventListener("click", () => addToCart(button.dataset.add))
  );
}

function addToCart(productId) {
  const product = findProduct(productId);
  if (!product) return;

  const existing = cart.find(item => item.product_id === productId);
  const nextQuantity = (existing?.quantity || 0) + 1;

  if (nextQuantity > Number(product.stock_quantity)) {
    toast("No more stock available for this item.");
    return;
  }

  if (existing) existing.quantity = nextQuantity;
  else cart.push({product_id: productId, quantity: 1});

  renderCart();
  toast(`${product.product_name} added to your bag`);
}

function changeQuantity(productId, delta) {
  const item = cart.find(i => i.product_id === productId);
  const product = findProduct(productId);

  if (!item || !product) return;

  const next = item.quantity + delta;

  if (next <= 0) cart = cart.filter(i => i.product_id !== productId);
  else if (next <= Number(product.stock_quantity)) item.quantity = next;
  else toast("No more stock available for this item.");

  renderCart();
}

function cartTotal() {
  return cart.reduce(
    (sum, item) =>
      sum + Number(findProduct(item.product_id)?.price_egp || 0) * item.quantity,
    0
  );
}

function renderCart() {
  const count = cart.reduce((sum, item) => sum + item.quantity, 0);

  cartCountEl.textContent = count;
  drawerCountEl.textContent = `(${count})`;
  cartTotalEl.textContent = money(cartTotal());
  $("checkout-total").textContent = money(cartTotal());

  checkoutOpen.disabled = cart.length === 0;
  saveCart();

  if (!cart.length) {
    cartItemsEl.innerHTML =
      '<p class="empty-cart">Your bag is empty. Add something you like.</p>';
    return;
  }

  cartItemsEl.innerHTML = cart.map(item => {
    const p = findProduct(item.product_id);
    const id = escapeHtml(item.product_id);

    return `<div class="cart-row">
      <img src="${photoFor(item.product_id)}"
        onerror="this.onerror=function(){this.style.visibility='hidden'};this.src='${svgFor(item.product_id)}'"
        alt="">
      <div>
        <strong>${escapeHtml(p?.product_name || item.product_id)}</strong>
        <small>${money(p?.price_egp || 0)} each</small>
        <button class="remove-link" data-remove="${id}">Remove</button>
      </div>
      <div class="quantity-controls">
        <button data-dec="${id}" aria-label="Decrease quantity">−</button>
        <span>${item.quantity}</span>
        <button data-inc="${id}" aria-label="Increase quantity">+</button>
      </div>
    </div>`;
  }).join("");

  cartItemsEl.querySelectorAll("[data-dec]").forEach(b =>
    b.addEventListener("click", () => changeQuantity(b.dataset.dec, -1))
  );

  cartItemsEl.querySelectorAll("[data-inc]").forEach(b =>
    b.addEventListener("click", () => changeQuantity(b.dataset.inc, 1))
  );

  cartItemsEl.querySelectorAll("[data-remove]").forEach(b =>
    b.addEventListener("click", () => {
      cart = cart.filter(i => i.product_id !== b.dataset.remove);
      renderCart();
    })
  );
}

function openCart() {
  cartDrawer.classList.add("open");
  overlay.classList.add("visible");
  cartDrawer.setAttribute("aria-hidden", "false");
  $("close-cart").focus();
}

function closeCart() {
  cartDrawer.classList.remove("open");
  overlay.classList.remove("visible");
  cartDrawer.setAttribute("aria-hidden", "true");
}

$("open-cart").addEventListener("click", openCart);
$("close-cart").addEventListener("click", closeCart);
overlay.addEventListener("click", closeCart);

document.addEventListener("keydown", e => {
  if (e.key === "Escape") closeCart();
});

$("search").addEventListener("input", e => {
  query = e.target.value;
  renderProducts();
});

$("sort").addEventListener("change", e => {
  sortBy = e.target.value;
  renderProducts();
});

checkoutOpen.addEventListener("click", () => {
  $("checkout-message").textContent = "";
  $("checkout-total").textContent = money(cartTotal());
  checkoutDialog.showModal();
});

$("checkout-close").addEventListener("click", () => checkoutDialog.close());
$("success-close").addEventListener("click", () => successDialog.close());

// Send confirmation using the order number only.
// Customer and order details are retrieved from Supabase.
async function sendConfirmation(orderNumber, email) {
  const note = $("success-note");

  try {
    const { data, error } = await db.functions.invoke(
      "send-order-email",
      {
        body: { order_number: orderNumber }
      }
    );

    if (error || data?.error) {
      throw error || new Error(data.error);
    }

    note.textContent = `A confirmation email was sent to ${email}.`;

  } catch (e) {
    console.error("Confirmation email error:", e);

    note.textContent =
      "Your order is saved, but we could not send the confirmation email.";
  }
}

$("checkout-form").addEventListener("submit", async event => {
  event.preventDefault();

  if (!cart.length) return;

  const form = event.currentTarget;
  const submit = $("place-order");
  const message = $("checkout-message");
  const formData = new FormData(form);

  const fullName = String(formData.get("full_name") || "").trim();
  const email = String(formData.get("email") || "").trim();

  if (!fullName) {
    message.textContent = "Please enter a name.";
    return;
  }

  submit.disabled = true;
  submit.textContent = "Placing order…";
  message.textContent = "";

  const items = cart.map(item => ({
    product_id: item.product_id,
    quantity: item.quantity
  }));

  const { data, error } = await db.rpc("place_order", {
    p_full_name: fullName,
    p_email: email || null,
    p_items: items
  });

  submit.disabled = false;
  submit.textContent = "Place demo order";

  if (error) {
    console.error(error);
    message.textContent =
      error.message || "The order could not be created. Please try again.";
    return;
  }

  const result = Array.isArray(data) ? data[0] : data;

  if (!result?.order_number) {
    message.textContent =
      "The order response was unexpected. Check the Supabase orders table before retrying.";
    return;
  }

  $("success-title").textContent =
    `Thank you, ${fullName.split(/\s+/)[0]}!`;

  $("success-note").textContent = email
    ? `Sending a confirmation email to ${email}…`
    : "Your demo order was saved. Add an email next time to get a confirmation.";

  $("success-order-number").textContent = result.order_number;
  $("success-order-total").textContent = money(result.total_amount);

  if (email) {
    sendConfirmation(result.order_number, email);
  }

  checkoutDialog.close();
  closeCart();
  successDialog.showModal();

  cart = [];
  form.reset();
  renderCart();

  await loadStore();
});

loadStore();
