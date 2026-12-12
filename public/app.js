const state = { products: [], selectedProduct: null, selectedColor: null, user: null, authMode: 'login', adminProducts: [] };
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
  const selected = $('#categorySelect').value;
  $('#categorySelect').innerHTML = '<option value="">Minden kategória</option>';
  for (const category of categories) {
    const option = document.createElement('option');
    option.value = category;
    option.textContent = category;
    $('#categorySelect').append(option);
  }
  $('#categorySelect').value = selected;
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
  $('#authModal').hidden = true;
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
  if (event.target.closest('[data-close-modal], [data-close-cart], [data-close-auth]') || event.target.id === 'overlay') closePanels();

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

Promise.all([loadCategories(), loadProducts(), loadCart(), loadCurrentUser()])
  .catch(error => toast(`Nem sikerült betölteni az adatokat: ${error.message}`));

function renderAuthState() {
  const user = state.user;
  $('#userChip').hidden = !user;
  $('#userChip').textContent = user ? `Szia, ${user.name}!` : '';
  $('#authButton').hidden = Boolean(user);
  $('#logoutButton').hidden = !user;
  $('#adminButton').hidden = !(user && user.role === 'admin');
  if (!user || user.role !== 'admin') $('#adminPanel').hidden = true;
}

async function loadCurrentUser() {
  const { user } = await api('/api/auth/me');
  state.user = user;
  renderAuthState();
}

function setAuthMode(mode) {
  state.authMode = mode;
  const registering = mode === 'register';
  $('#authTitle').textContent = registering ? 'Regisztráció' : 'Bejelentkezés';
  $('#authSubmit').textContent = registering ? 'Regisztrálok' : 'Bejelentkezés';
  $('#authNameLabel').hidden = !registering;
  $('#authName').required = registering;
  $('#authPassword').autocomplete = registering ? 'new-password' : 'current-password';
  $('#loginTab').classList.toggle('selected', !registering);
  $('#registerTab').classList.toggle('selected', registering);
  $('#authError').hidden = true;
}

function openAuth() {
  closePanels();
  setAuthMode('login');
  $('#overlay').hidden = false;
  $('#authModal').hidden = false;
}

$('#authButton').addEventListener('click', openAuth);
$('#loginTab').addEventListener('click', () => setAuthMode('login'));
$('#registerTab').addEventListener('click', () => setAuthMode('register'));
$('#logoutButton').addEventListener('click', async () => {
  await api('/api/auth/logout', { method: 'POST', body: '{}' });
  state.user = null;
  renderAuthState();
  await loadCart();
  toast('Kiléptél.');
});

$('#authForm').addEventListener('submit', async event => {
  event.preventDefault();
  const registering = state.authMode === 'register';
  try {
    const { user } = await api(registering ? '/api/auth/register' : '/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({
        name: $('#authName').value.trim(),
        email: $('#authEmail').value.trim(),
        password: $('#authPassword').value
      })
    });
    state.user = user;
    renderAuthState();
    closePanels();
    await loadCart();
    toast(registering ? 'Sikeres regisztráció, üdv az OtthonPontban!' : `Üdv újra, ${user.name}!`);
  } catch (error) {
    $('#authError').textContent = error.message;
    $('#authError').hidden = false;
  }
});

async function loadAdmin() {
  const [{ stats }, { products }, { users }] = await Promise.all([
    api('/api/admin/stats'), api('/api/admin/products'), api('/api/admin/users')
  ]);
  state.adminProducts = products;
  $('#adminStats').innerHTML = [
    [stats.products, 'termék'], [stats.users, 'regisztrált felhasználó'],
    [stats.cartItems, 'termék kosarakban'], [stats.lowStock, 'alacsony készletű termék']
  ].map(([value, label]) => `<article class="stat-card"><strong>${value}</strong><span>${label}</span></article>`).join('');

  $('#adminProductList').innerHTML = products.map(product => `
    <div class="admin-row">
      <img src="${product.image}" alt="">
      <div><strong>${product.name}</strong><p>${product.category} · ${money(product.price)} · készlet: ${product.stock}</p></div>
      <button type="button" data-edit-product="${product.id}">Szerkesztés</button>
      <button type="button" class="danger" data-delete-product="${product.id}">Törlés</button>
    </div>`).join('');

  $('#adminUserList').innerHTML = users.map(user => `
    <div class="admin-row">
      <div><strong>${user.name}</strong><p>${user.email} · regisztráció: ${user.createdAt}</p></div>
      <select data-user-role="${user.id}" aria-label="${user.name} szerepköre">
        <option value="user" ${user.role === 'user' ? 'selected' : ''}>Felhasználó</option>
        <option value="admin" ${user.role === 'admin' ? 'selected' : ''}>Admin</option>
      </select>
    </div>`).join('');
}

function resetProductForm() {
  $('#productForm').reset();
  $('#adminProductId').value = '';
  $('#adminStock').value = 1;
  $('#adminRating').value = 4.5;
  $('#productFormTitle').textContent = 'Új termék';
}

$('#adminButton').addEventListener('click', async () => {
  $('#adminPanel').hidden = false;
  $('#adminPanel').scrollIntoView({ behavior: 'smooth' });
  try { await loadAdmin(); } catch (error) { toast(error.message); }
});
$('#closeAdminButton').addEventListener('click', () => { $('#adminPanel').hidden = true; });
$('#resetProductForm').addEventListener('click', resetProductForm);

$('#productForm').addEventListener('submit', async event => {
  event.preventDefault();
  const id = $('#adminProductId').value;
  const colors = $('#adminColors').value.split(',').map(part => {
    const [name, hex] = part.split(':').map(value => value.trim());
    return { name, hex };
  });
  const body = {
    name: $('#adminName').value.trim(), category: $('#adminCategory').value.trim(),
    price: Number($('#adminPrice').value), oldPrice: Number($('#adminOldPrice').value || $('#adminPrice').value),
    stock: Number($('#adminStock').value), rating: Number($('#adminRating').value),
    image: $('#adminImage').value.trim(), description: $('#adminDescription').value.trim(), colors
  };
  try {
    await api(id ? `/api/admin/products/${id}` : '/api/admin/products', {
      method: id ? 'PUT' : 'POST', body: JSON.stringify(body)
    });
    resetProductForm();
    await Promise.all([loadAdmin(), loadProducts(), loadCategories()]);
    toast('A termék mentve az adatbázisba.');
  } catch (error) { toast(error.message); }
});

document.addEventListener('click', async event => {
  const edit = event.target.closest('[data-edit-product]');
  if (edit) {
    const product = state.adminProducts.find(item => item.id === Number(edit.dataset.editProduct));
    if (!product) return;
    $('#adminProductId').value = product.id;
    $('#adminName').value = product.name;
    $('#adminCategory').value = product.category;
    $('#adminPrice').value = product.price;
    $('#adminOldPrice').value = product.oldPrice;
    $('#adminStock').value = product.stock;
    $('#adminRating').value = product.rating;
    $('#adminImage').value = product.image;
    $('#adminDescription').value = product.description;
    $('#adminColors').value = product.colors.map(color => `${color.name}:${color.hex}`).join(', ');
    $('#productFormTitle').textContent = 'Termék szerkesztése';
    $('#productForm').scrollIntoView({ behavior: 'smooth' });
  }

  const remove = event.target.closest('[data-delete-product]');
  if (remove && confirm('Biztosan törlöd ezt a terméket az adatbázisból?')) {
    try {
      await api(`/api/admin/products/${remove.dataset.deleteProduct}`, { method: 'DELETE' });
      await Promise.all([loadAdmin(), loadProducts(), loadCart()]);
      toast('A terméket töröltem.');
    } catch (error) { toast(error.message); }
  }
});

document.addEventListener('change', async event => {
  const select = event.target.closest('[data-user-role]');
  if (!select) return;
  try {
    await api(`/api/admin/users/${select.dataset.userRole}`, {
      method: 'PATCH', body: JSON.stringify({ role: select.value })
    });
    toast('A szerepkör frissítve.');
    await loadAdmin();
  } catch (error) {
    toast(error.message);
    await loadAdmin();
  }
});
