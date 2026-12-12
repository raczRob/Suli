const test = require('node:test');
const assert = require('node:assert/strict');
const { createServer } = require('../server');

async function withServer(run) {
  const server = createServer({ dbPath: ':memory:' });
  await new Promise(resolve => server.listen(0, resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    await run(base);
  } finally {
    await new Promise(resolve => server.close(resolve));
    server.db.close();
  }
}

async function login(base, email = 'admin@otthonpont.hu', password = 'Admin123!') {
  const response = await fetch(`${base}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password })
  });
  assert.equal(response.status, 200);
  return response.headers.get('set-cookie').split(';')[0];
}

test('a terméklista az SQLite adatbázisból érkezik', async () => {
  await withServer(async base => {
    const response = await fetch(`${base}/api/products`);
    const data = await response.json();
    assert.equal(response.status, 200);
    assert.ok(data.products.length >= 10);
    assert.ok(data.products[0].colors.length >= 2);
  });
});

test('keresés és kategóriaszűrés működik', async () => {
  await withServer(async base => {
    const response = await fetch(`${base}/api/products?category=Világítás`);
    const data = await response.json();
    assert.ok(data.products.length > 0);
    assert.ok(data.products.every(product => product.category === 'Világítás'));
  });
});

test('termék színnel kosárba tehető, a végösszeg számolódik', async () => {
  await withServer(async base => {
    const headers = { 'Content-Type': 'application/json', 'x-cart-id': 'teszt-kosar' };
    const response = await fetch(`${base}/api/cart/items`, {
      method: 'POST', headers,
      body: JSON.stringify({ productId: 1, color: 'Homok', quantity: 2 })
    });
    const cart = await response.json();
    assert.equal(response.status, 201);
    assert.equal(cart.itemCount, 2);
    assert.equal(cart.total, 699980);
  });
});

test('hibás szín esetén a backend hibát ad', async () => {
  await withServer(async base => {
    const response = await fetch(`${base}/api/cart/items`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-cart-id': 'teszt-hiba' },
      body: JSON.stringify({ productId: 1, color: 'Nem létező szín', quantity: 1 })
    });
    assert.equal(response.status, 400);
  });
});

test('felhasználó regisztrálhat, bejelentkezhet és lekérheti a saját adatait', async () => {
  await withServer(async base => {
    const register = await fetch(`${base}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Teszt Elek', email: 'elek@example.hu', password: 'Teszt123!' })
    });
    assert.equal(register.status, 201);
    const cookie = register.headers.get('set-cookie').split(';')[0];

    const me = await fetch(`${base}/api/auth/me`, { headers: { Cookie: cookie } });
    const data = await me.json();
    assert.equal(data.user.email, 'elek@example.hu');
    assert.equal(data.user.role, 'user');

    const duplicate = await fetch(`${base}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Teszt Elek', email: 'elek@example.hu', password: 'Teszt123!' })
    });
    assert.equal(duplicate.status, 409);
  });
});

test('admin felület csak admin jogosultsággal érhető el', async () => {
  await withServer(async base => {
    const anonymous = await fetch(`${base}/api/admin/stats`);
    assert.equal(anonymous.status, 401);

    const cookie = await login(base);
    const stats = await fetch(`${base}/api/admin/stats`, { headers: { Cookie: cookie } });
    assert.equal(stats.status, 200);
    assert.ok((await stats.json()).stats.products >= 10);
  });
});

test('admin új terméket hozhat létre az adatbázisban', async () => {
  await withServer(async base => {
    const cookie = await login(base);
    const response = await fetch(`${base}/api/admin/products`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookie },
      body: JSON.stringify({
        name: 'Teszt szék', category: 'Étkező', price: 45990, oldPrice: 54990,
        stock: 5, rating: 4.4, image: 'https://example.com/szek.jpg',
        description: 'Admin felületen létrehozott termék.',
        colors: [{ name: 'Tölgy', hex: '#b98a5e' }, { name: 'Fekete', hex: '#242424' }]
      })
    });
    assert.equal(response.status, 201);
    const { product } = await response.json();
    assert.equal(product.name, 'Teszt szék');
    assert.equal(product.colors.length, 2);
  });
});
