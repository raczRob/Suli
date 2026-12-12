const state = { products: [], selectedProduct: null, selectedColor: null };
const cartId = localStorage.getItem('otthonpont-cart-id') || crypto.randomUUID();
localStorage.setItem('otthonpont-cart-id', cartId);

const $ = selector => document.querySelector(selector);
const money = value => new Intl.NumberFormat('hu-HU', { style: 'currency', currency: 'HUF', maximumFractionDigits: 0 }).format(value);

async function api(path, options = {}) {
  const response = await fetch(path, {
    ...options,
    headers: { 'Content-Type': 'application/json', 'x-cart-id': cartId, ...(options.headers || {}) }
  });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || 'Hiba történt.');
  return data;
}

function toast(message) {
  const element = $('#toast');
  element.textContent = message;
  element.hidden = false;
  setTimeout(() => { element.hidden = true; }, 2600);
}

async function loadCategories() {
  const { categories } = await api('/api/categories');
  for (const category of categories) {
    const option = document.createElement('option');
    option.value = category;
    option.textContent = category;
    $('#categorySelect').append(option);
  }
}

async function loadProducts() {
  const params = new URLSearchParams({
    search: $('#searchInput').value.trim(),
    category: $('#categorySelect').value,
    sort: $('#sortSelect').value
  });
  const { products } = await api(`/api/products?${params}`);
  state.products = products;
  $('#resultInfo').textContent = `${products.length} termék`;
  $('#emptyState').hidden = products.length > 0;
  $('#productGrid').innerHTML = products.map(product => `
    <article class="product-card" data-product-id="${product.id}" tabindex="0">
      <img src="${product.image}" alt="${product.name}" loading="lazy">
      <div class="card-body">
        <span class="category">${product.category}</span>
        <h3>${product.name}</h3>
        <div class="rating">★ ${product.rating.toLocaleString('hu-HU')}</div>
        <p class="price"><strong>${money(product.price)}</strong><s>${money(product.oldPrice)}</s></p>
        <div class="dots" aria-label="Elérhető színek">
          ${product.colors.map(color => `<span class="dot" title="${color.name}" style="background:${color.hex}"></span>`).join('')}
        </div>
      </div>
    </article>`).join('');
}

function openProduct(product) {
  state.selectedProduct = product;
  state.selectedColor = product.colors[0].name;
  $('#modalImage').src = product.image;
  $('#modalImage').alt = product.name;
  $('#modalCategory').textContent = product.category;
  $('#modalTitle').textContent = product.name;
  $('#modalRating').textContent = `★ ${product.rating.toLocaleString('hu-HU')} értékelés`;
  $('#modalDescription').textContent = product.description;
  $('#modalPrice').textContent = money(product.price);
  $('#modalOldPrice').textContent = money(product.oldPrice);
  $('#modalStock').textContent = product.stock > 0 ? `Készleten: ${product.stock} db` : 'Jelenleg nincs készleten';
  $('#quantityInput').value = 1;
  renderColors();
  $('#overlay').hidden = false;
  $('#productModal').hidden = false;
}

function renderColors() {
  $('#selectedColorName').textContent = state.selectedColor;
  $('#colorOptions').innerHTML = state.selectedProduct.colors.map(color => `
    <button type="button" class="color-option ${color.name === state.selectedColor ? 'selected' : ''}"
      data-color="${color.name}" title="${color.name}" aria-label="${color.name} szín"
      style="background:${color.hex}"></button>`).join('');
}

function closePanels() {
  $('#overlay').hidden = true;
  $('#productModal').hidden = true;
  $('#cartDrawer').hidden = true;
}

async function loadCart() {
  const cart = await api('/api/cart');
  $('#cartCount').textContent = cart.itemCount;
  $('#cartTotal').textContent = money(cart.total);
  $('#cartEmpty').hidden = cart.items.length > 0;
  $('#cartItems').innerHTML = cart.items.map(item => `
    <article class="cart-item">
      <img src="${item.image}" alt="${item.name}">
      <div>
        <h3>${item.name}</h3>
        <p>Szín: ${item.color}</p>
        <p><strong>${money(item.subtotal)}</strong> (${money(item.price)} / db)</p>
        <div class="qty-row">
          <button type="button" data-action="decrease" data-id="${item.productId}" data-color="${item.color}" data-qty="${item.quantity}">−</button>
          <strong>${item.quantity}</strong>
          <button type="button" data-action="increase" data-id="${item.productId}" data-color="${item.color}" data-qty="${item.quantity}">+</button>
          <button type="button" class="remove" data-action="remove" data-id="${item.productId}" data-color="${item.color}">Törlés</button>
        </div>
      </div>
    </article>`).join('');
  return cart;
}

async function addToCart() {
  try {
    await api('/api/cart/items', {
      method: 'POST',
      body: JSON.stringify({
        productId: state.selectedProduct.id,
        color: state.selectedColor,
        quantity: Number($('#quantityInput').value)
      })
    });
    await loadCart();
    closePanels();
    $('#overlay').hidden = false;
    $('#cartDrawer').hidden = false;
    toast('A termék bekerült a kosárba.');
  } catch (error) {
    toast(error.message);
  }
}

document.addEventListener('click', async event => {
  const card = event.target.closest('[data-product-id]');
  if (card) {
    const product = state.products.find(item => item.id === Number(card.dataset.productId));
    if (product) openProduct(product);
  }
  const color = event.target.closest('[data-color].color-option');
  if (color) {
    state.selectedColor = color.dataset.color;
    renderColors();
  }
  if (event.target.closest('[data-close-modal], [data-close-cart]') || event.target.id === 'overlay') closePanels();

  const cartAction = event.target.closest('[data-action]');
  if (cartAction) {
    const { action, id, color: itemColor, qty } = cartAction.dataset;
    try {
      if (action === 'remove' || (action === 'decrease' && Number(qty) <= 1)) {
        await api('/api/cart/items', { method: 'DELETE', body: JSON.stringify({ productId: Number(id), color: itemColor }) });
      } else {
        await api('/api/cart/items', {
          method: 'PATCH',
          body: JSON.stringify({ productId: Number(id), color: itemColor, quantity: Number(qty) + (action === 'increase' ? 1 : -1) })
        });
      }
      await loadCart();
    } catch (error) { toast(error.message); }
  }
});

$('#cartButton').addEventListener('click', async () => {
  await loadCart();
  $('#overlay').hidden = false;
  $('#cartDrawer').hidden = false;
});
$('#addToCartButton').addEventListener('click', addToCart);
for (const id of ['#searchInput', '#categorySelect', '#sortSelect']) {
  $(id).addEventListener('input', () => loadProducts().catch(error => toast(error.message)));
}

Promise.all([loadCategories(), loadProducts(), loadCart()])
  .catch(error => toast(`Nem sikerült betölteni az adatokat: ${error.message}`));
