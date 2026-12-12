const test = require('node:test');
const assert = require('node:assert/strict');
const { createServer } = require('../server');

async function withServer(run) {
  const server = createServer();
  await new Promise(resolve => server.listen(0, resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  try { await run(base); } finally { await new Promise(resolve => server.close(resolve)); }
}

test('a terméklista visszaadja a lakberendezési termékeket', async () => {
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
