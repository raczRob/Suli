const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { URL } = require('node:url');

const root = __dirname;
const publicDir = path.join(root, 'public');
const products = JSON.parse(fs.readFileSync(path.join(root, 'data', 'products.json'), 'utf8'));
const carts = new Map();

const mime = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml'
};

function sendJson(res, status, data) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(data));
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let body = '';
    req.on('data', chunk => {
      body += chunk;
      if (body.length > 1_000_000) reject(new Error('Túl nagy kérés'));
    });
    req.on('end', () => {
      if (!body) return resolve({});
      try { resolve(JSON.parse(body)); } catch { reject(new Error('Hibás JSON')); }
    });
    req.on('error', reject);
  });
}

function getCart(req) {
  const cartId = String(req.headers['x-cart-id'] || 'default').slice(0, 80);
  if (!carts.has(cartId)) carts.set(cartId, new Map());
  return carts.get(cartId);
}

function cartView(cart) {
  const items = [...cart.values()].map(item => {
    const product = products.find(p => p.id === item.productId);
    return { ...item, name: product.name, image: product.image, price: product.price, subtotal: product.price * item.quantity };
  });
  return {
    items,
    itemCount: items.reduce((sum, item) => sum + item.quantity, 0),
    total: items.reduce((sum, item) => sum + item.subtotal, 0)
  };
}

function validateCartInput(body) {
  const product = products.find(p => p.id === Number(body.productId));
  if (!product) return { error: 'A termék nem található.' };
  const color = product.colors.find(c => c.name === body.color);
  if (!color) return { error: 'Válassz érvényes színt.' };
  const quantity = Number(body.quantity ?? 1);
  if (!Number.isInteger(quantity) || quantity < 1 || quantity > 99) {
    return { error: 'A mennyiség 1 és 99 között lehet.' };
  }
  return { product, color, quantity };
}

async function handleApi(req, res, url) {
  if (req.method === 'GET' && url.pathname === '/api/products') {
    const search = (url.searchParams.get('search') || '').toLocaleLowerCase('hu-HU');
    const category = url.searchParams.get('category') || '';
    const sort = url.searchParams.get('sort') || 'featured';
    let result = products.filter(product =>
      (!category || product.category === category) &&
      (!search || `${product.name} ${product.category} ${product.description}`.toLocaleLowerCase('hu-HU').includes(search))
    );
    if (sort === 'price-asc') result = [...result].sort((a, b) => a.price - b.price);
    if (sort === 'price-desc') result = [...result].sort((a, b) => b.price - a.price);
    if (sort === 'rating') result = [...result].sort((a, b) => b.rating - a.rating);
    return sendJson(res, 200, { products: result });
  }

  if (req.method === 'GET' && url.pathname === '/api/categories') {
    return sendJson(res, 200, { categories: [...new Set(products.map(p => p.category))] });
  }

  const productMatch = url.pathname.match(/^\/api\/products\/(\d+)$/);
  if (req.method === 'GET' && productMatch) {
    const product = products.find(p => p.id === Number(productMatch[1]));
    return product ? sendJson(res, 200, { product }) : sendJson(res, 404, { error: 'A termék nem található.' });
  }

  if (url.pathname === '/api/cart' && req.method === 'GET') {
    return sendJson(res, 200, cartView(getCart(req)));
  }

  if (url.pathname === '/api/cart/items' && req.method === 'POST') {
    const body = await readBody(req);
    const valid = validateCartInput(body);
    if (valid.error) return sendJson(res, 400, { error: valid.error });
    const cart = getCart(req);
    const key = `${valid.product.id}:${valid.color.name}`;
    const existing = cart.get(key);
    cart.set(key, {
      productId: valid.product.id,
      color: valid.color.name,
      quantity: Math.min(99, (existing?.quantity || 0) + valid.quantity)
    });
    return sendJson(res, 201, cartView(cart));
  }

  if (url.pathname === '/api/cart/items' && req.method === 'PATCH') {
    const body = await readBody(req);
    const valid = validateCartInput(body);
    if (valid.error) return sendJson(res, 400, { error: valid.error });
    const cart = getCart(req);
    cart.set(`${valid.product.id}:${valid.color.name}`, {
      productId: valid.product.id, color: valid.color.name, quantity: valid.quantity
    });
    return sendJson(res, 200, cartView(cart));
  }

  if (url.pathname === '/api/cart/items' && req.method === 'DELETE') {
    const body = await readBody(req);
    const cart = getCart(req);
    cart.delete(`${Number(body.productId)}:${body.color}`);
    return sendJson(res, 200, cartView(cart));
  }

  return sendJson(res, 404, { error: 'Nem található végpont.' });
}

function createServer() {
  return http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url, 'http://localhost');
      if (url.pathname.startsWith('/api/')) return await handleApi(req, res, url);

      const requested = url.pathname === '/' ? 'index.html' : url.pathname.slice(1);
      const filePath = path.normalize(path.join(publicDir, requested));
      if (!filePath.startsWith(publicDir) || !fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
        res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
        return res.end('404 – Az oldal nem található');
      }
      res.writeHead(200, { 'Content-Type': mime[path.extname(filePath)] || 'application/octet-stream' });
      fs.createReadStream(filePath).pipe(res);
    } catch (error) {
      sendJson(res, 400, { error: error.message || 'Hibás kérés.' });
    }
  });
}

if (require.main === module) {
  const port = Number(process.env.PORT || 3000);
  createServer().listen(port, () => {
    console.log(`Lakberendezési webshop: http://localhost:${port}`);
  });
}

module.exports = { createServer, products };
