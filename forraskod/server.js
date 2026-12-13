const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { URL } = require('node:url');
const { DatabaseSync } = require('node:sqlite');

const root = __dirname;
const publicDir = path.join(root, 'public');
const seedProducts = JSON.parse(fs.readFileSync(path.join(root, 'data', 'products.json'), 'utf8'));

const mime = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml'
};

function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${hash}`;
}

function verifyPassword(password, stored) {
  const [salt, expected] = String(stored).split(':');
  if (!salt || !expected) return false;
  const actual = crypto.scryptSync(password, salt, 64);
  const expectedBuffer = Buffer.from(expected, 'hex');
  return actual.length === expectedBuffer.length && crypto.timingSafeEqual(actual, expectedBuffer);
}

function sha256(value) {
  return crypto.createHash('sha256').update(value).digest('hex');
}

function openDatabase(dbPath = process.env.DATABASE_PATH || path.join(root, 'data', 'otthonpont.db')) {
  if (dbPath !== ':memory:') fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  const db = new DatabaseSync(dbPath);
  db.exec(`
    PRAGMA foreign_keys = ON;
    CREATE TABLE IF NOT EXISTS products (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      category TEXT NOT NULL,
      price INTEGER NOT NULL CHECK (price >= 0),
      old_price INTEGER NOT NULL CHECK (old_price >= 0),
      rating REAL NOT NULL DEFAULT 0,
      stock INTEGER NOT NULL DEFAULT 0 CHECK (stock >= 0),
      description TEXT NOT NULL DEFAULT '',
      image TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
    CREATE TABLE IF NOT EXISTS product_colors (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      product_id INTEGER NOT NULL REFERENCES products(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      hex TEXT NOT NULL,
      UNIQUE(product_id, name)
    );
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE COLLATE NOCASE,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'user' CHECK (role IN ('user', 'admin')),
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
    CREATE TABLE IF NOT EXISTS sessions (
      token_hash TEXT PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      expires_at TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
    CREATE TABLE IF NOT EXISTS cart_items (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      cart_key TEXT NOT NULL,
      product_id INTEGER NOT NULL REFERENCES products(id) ON DELETE CASCADE,
      color TEXT NOT NULL,
      quantity INTEGER NOT NULL CHECK (quantity BETWEEN 1 AND 99),
      UNIQUE(cart_key, product_id, color)
    );
  `);

  const productCount = db.prepare('SELECT COUNT(*) AS count FROM products').get().count;
  if (productCount === 0) {
    const insertProduct = db.prepare(`
      INSERT INTO products (id, name, category, price, old_price, rating, stock, description, image)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`);
    const insertColor = db.prepare('INSERT INTO product_colors (product_id, name, hex) VALUES (?, ?, ?)');
    db.exec('BEGIN');
    try {
      for (const product of seedProducts) {
        insertProduct.run(product.id, product.name, product.category, product.price, product.oldPrice,
          product.rating, product.stock, product.description, product.image);
        for (const color of product.colors) insertColor.run(product.id, color.name, color.hex);
      }
      db.exec('COMMIT');
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }
  }

  const adminEmail = process.env.ADMIN_EMAIL || 'admin@otthonpont.hu';
  const adminPassword = process.env.ADMIN_PASSWORD || 'Admin123!';
  const existingAdmin = db.prepare("SELECT id FROM users WHERE role = 'admin' LIMIT 1").get();
  if (!existingAdmin) {
    db.prepare('INSERT OR IGNORE INTO users (name, email, password_hash, role) VALUES (?, ?, ?, ?)')
      .run('Adminisztrátor', adminEmail, hashPassword(adminPassword), 'admin');
  }
  return db;
}

function productFromRow(db, row) {
  if (!row) return null;
  const colors = db.prepare('SELECT name, hex FROM product_colors WHERE product_id = ? ORDER BY id').all(row.id);
  return {
    id: row.id, name: row.name, category: row.category, price: row.price,
    oldPrice: row.old_price, rating: row.rating, stock: row.stock,
    description: row.description, image: row.image, colors
  };
}

function listProducts(db, { search = '', category = '', sort = 'featured' } = {}) {
  let rows = db.prepare('SELECT * FROM products').all();
  const needle = search.toLocaleLowerCase('hu-HU');
  rows = rows.filter(row =>
    (!category || row.category === category) &&
    (!needle || `${row.name} ${row.category} ${row.description}`.toLocaleLowerCase('hu-HU').includes(needle))
  );
  if (sort === 'price-asc') rows.sort((a, b) => a.price - b.price);
  if (sort === 'price-desc') rows.sort((a, b) => b.price - a.price);
  if (sort === 'rating') rows.sort((a, b) => b.rating - a.rating);
  return rows.map(row => productFromRow(db, row));
}

function publicUser(row) {
  return row ? { id: row.id, name: row.name, email: row.email, role: row.role, createdAt: row.created_at } : null;
}

function sendJson(res, status, data, headers = {}) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', ...headers });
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

function parseCookies(req) {
  return Object.fromEntries(String(req.headers.cookie || '').split(';').map(part => {
    const index = part.indexOf('=');
    return index < 0 ? [part.trim(), ''] : [part.slice(0, index).trim(), decodeURIComponent(part.slice(index + 1))];
  }).filter(([key]) => key));
}

function currentUser(db, req) {
  const token = parseCookies(req).otthonpont_session;
  if (!token) return null;
  return db.prepare(`
    SELECT users.* FROM sessions JOIN users ON users.id = sessions.user_id
    WHERE sessions.token_hash = ? AND sessions.expires_at > CURRENT_TIMESTAMP`).get(sha256(token)) || null;
}

function createSession(db, userId) {
  const token = crypto.randomBytes(32).toString('base64url');
  const expires = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();
  db.prepare('INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)')
    .run(sha256(token), userId, expires);
  return `otthonpont_session=${encodeURIComponent(token)}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${7 * 24 * 60 * 60}`;
}

function cartKey(req, user) {
  return user ? `user:${user.id}` : `guest:${String(req.headers['x-cart-id'] || 'default').slice(0, 80)}`;
}

function cartView(db, key) {
  const rows = db.prepare(`
    SELECT cart_items.product_id, cart_items.color, cart_items.quantity,
           products.name, products.image, products.price
    FROM cart_items JOIN products ON products.id = cart_items.product_id
    WHERE cart_items.cart_key = ? ORDER BY cart_items.id`).all(key);
  const items = rows.map(row => ({
    productId: row.product_id, color: row.color, quantity: row.quantity,
    name: row.name, image: row.image, price: row.price, subtotal: row.price * row.quantity
  }));
  return {
    items,
    itemCount: items.reduce((sum, item) => sum + item.quantity, 0),
    total: items.reduce((sum, item) => sum + item.subtotal, 0)
  };
}

function validateCartInput(db, body) {
  const row = db.prepare('SELECT * FROM products WHERE id = ?').get(Number(body.productId));
  if (!row) return { error: 'A termék nem található.' };
  const product = productFromRow(db, row);
  const color = product.colors.find(item => item.name === body.color);
  if (!color) return { error: 'Válassz érvényes színt.' };
  const quantity = Number(body.quantity ?? 1);
  if (!Number.isInteger(quantity) || quantity < 1 || quantity > 99) {
    return { error: 'A mennyiség 1 és 99 között lehet.' };
  }
  return { product, color, quantity };
}

function validateProductInput(body) {
  const product = {
    name: String(body.name || '').trim(),
    category: String(body.category || '').trim(),
    price: Number(body.price),
    oldPrice: Number(body.oldPrice ?? body.price),
    rating: Number(body.rating ?? 0),
    stock: Number(body.stock ?? 0),
    description: String(body.description || '').trim(),
    image: String(body.image || '').trim(),
    colors: Array.isArray(body.colors) ? body.colors.map(color => ({
      name: String(color.name || '').trim(), hex: String(color.hex || '').trim()
    })).filter(color => color.name && /^#[0-9a-f]{6}$/i.test(color.hex)) : []
  };
  if (!product.name || !product.category) return { error: 'A terméknév és a kategória kötelező.' };
  if (!Number.isInteger(product.price) || product.price < 0) return { error: 'Érvényes ár szükséges.' };
  if (!Number.isInteger(product.oldPrice) || product.oldPrice < 0) return { error: 'Érvényes régi ár szükséges.' };
  if (!Number.isInteger(product.stock) || product.stock < 0) return { error: 'Érvényes készlet szükséges.' };
  if (Number.isNaN(product.rating) || product.rating < 0 || product.rating > 5) return { error: 'Az értékelés 0 és 5 között lehet.' };
  if (product.colors.length === 0) return { error: 'Legalább egy érvényes szín szükséges.' };
  return { product };
}

function saveProduct(db, input, id = null) {
  db.exec('BEGIN');
  try {
    let productId = id;
    if (id) {
      const result = db.prepare(`
        UPDATE products SET name=?, category=?, price=?, old_price=?, rating=?, stock=?,
          description=?, image=?, updated_at=CURRENT_TIMESTAMP WHERE id=?`)
        .run(input.name, input.category, input.price, input.oldPrice, input.rating,
          input.stock, input.description, input.image, id);
      if (result.changes === 0) throw new Error('A termék nem található.');
      db.prepare('DELETE FROM product_colors WHERE product_id = ?').run(id);
    } else {
      const result = db.prepare(`
        INSERT INTO products (name, category, price, old_price, rating, stock, description, image)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)`)
        .run(input.name, input.category, input.price, input.oldPrice, input.rating,
          input.stock, input.description, input.image);
      productId = Number(result.lastInsertRowid);
    }
    const insertColor = db.prepare('INSERT INTO product_colors (product_id, name, hex) VALUES (?, ?, ?)');
    for (const color of input.colors) insertColor.run(productId, color.name, color.hex);
    db.exec('COMMIT');
    return productFromRow(db, db.prepare('SELECT * FROM products WHERE id = ?').get(productId));
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}

async function handleApi(db, req, res, url) {
  const user = currentUser(db, req);

  if (req.method === 'GET' && url.pathname === '/api/products') {
    return sendJson(res, 200, { products: listProducts(db, {
      search: url.searchParams.get('search') || '',
      category: url.searchParams.get('category') || '',
      sort: url.searchParams.get('sort') || 'featured'
    }) });
  }

  if (req.method === 'GET' && url.pathname === '/api/categories') {
    const rows = db.prepare('SELECT DISTINCT category FROM products ORDER BY category').all();
    return sendJson(res, 200, { categories: rows.map(row => row.category) });
  }

  const productMatch = url.pathname.match(/^\/api\/products\/(\d+)$/);
  if (req.method === 'GET' && productMatch) {
    const product = productFromRow(db, db.prepare('SELECT * FROM products WHERE id = ?').get(Number(productMatch[1])));
    return product ? sendJson(res, 200, { product }) : sendJson(res, 404, { error: 'A termék nem található.' });
  }

  if (req.method === 'POST' && url.pathname === '/api/auth/register') {
    const body = await readBody(req);
    const name = String(body.name || '').trim();
    const email = String(body.email || '').trim().toLowerCase();
    const password = String(body.password || '');
    if (name.length < 2) return sendJson(res, 400, { error: 'Add meg a neved.' });
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return sendJson(res, 400, { error: 'Érvényes email cím szükséges.' });
    if (password.length < 8) return sendJson(res, 400, { error: 'A jelszó legalább 8 karakter legyen.' });
    try {
      const result = db.prepare('INSERT INTO users (name, email, password_hash) VALUES (?, ?, ?)')
        .run(name, email, hashPassword(password));
      const created = db.prepare('SELECT * FROM users WHERE id = ?').get(Number(result.lastInsertRowid));
      return sendJson(res, 201, { user: publicUser(created) }, { 'Set-Cookie': createSession(db, created.id) });
    } catch (error) {
      if (String(error.message).includes('UNIQUE')) return sendJson(res, 409, { error: 'Ez az email cím már regisztrálva van.' });
      throw error;
    }
  }

  if (req.method === 'POST' && url.pathname === '/api/auth/login') {
    const body = await readBody(req);
    const email = String(body.email || '').trim().toLowerCase();
    const found = db.prepare('SELECT * FROM users WHERE email = ?').get(email);
    if (!found || !verifyPassword(String(body.password || ''), found.password_hash)) {
      return sendJson(res, 401, { error: 'Hibás email cím vagy jelszó.' });
    }
    return sendJson(res, 200, { user: publicUser(found) }, { 'Set-Cookie': createSession(db, found.id) });
  }

  if (req.method === 'POST' && url.pathname === '/api/auth/logout') {
    const token = parseCookies(req).otthonpont_session;
    if (token) db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(sha256(token));
    return sendJson(res, 200, { ok: true }, {
      'Set-Cookie': 'otthonpont_session=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0'
    });
  }

  if (req.method === 'GET' && url.pathname === '/api/auth/me') {
    return sendJson(res, 200, { user: publicUser(user) });
  }

  if (url.pathname === '/api/cart' && req.method === 'GET') {
    return sendJson(res, 200, cartView(db, cartKey(req, user)));
  }

  if (url.pathname === '/api/cart/items' && req.method === 'POST') {
    const valid = validateCartInput(db, await readBody(req));
    if (valid.error) return sendJson(res, 400, { error: valid.error });
    const key = cartKey(req, user);
    db.prepare(`
      INSERT INTO cart_items (cart_key, product_id, color, quantity) VALUES (?, ?, ?, ?)
      ON CONFLICT(cart_key, product_id, color)
      DO UPDATE SET quantity = MIN(99, cart_items.quantity + excluded.quantity)`)
      .run(key, valid.product.id, valid.color.name, valid.quantity);
    return sendJson(res, 201, cartView(db, key));
  }

  if (url.pathname === '/api/cart/items' && req.method === 'PATCH') {
    const valid = validateCartInput(db, await readBody(req));
    if (valid.error) return sendJson(res, 400, { error: valid.error });
    const key = cartKey(req, user);
    db.prepare(`
      INSERT INTO cart_items (cart_key, product_id, color, quantity) VALUES (?, ?, ?, ?)
      ON CONFLICT(cart_key, product_id, color) DO UPDATE SET quantity = excluded.quantity`)
      .run(key, valid.product.id, valid.color.name, valid.quantity);
    return sendJson(res, 200, cartView(db, key));
  }

  if (url.pathname === '/api/cart/items' && req.method === 'DELETE') {
    const body = await readBody(req);
    const key = cartKey(req, user);
    db.prepare('DELETE FROM cart_items WHERE cart_key = ? AND product_id = ? AND color = ?')
      .run(key, Number(body.productId), String(body.color || ''));
    return sendJson(res, 200, cartView(db, key));
  }

  if (url.pathname.startsWith('/api/admin/')) {
    if (!user) return sendJson(res, 401, { error: 'Bejelentkezés szükséges.' });
    if (user.role !== 'admin') return sendJson(res, 403, { error: 'Admin jogosultság szükséges.' });

    if (req.method === 'GET' && url.pathname === '/api/admin/stats') {
      const stats = {
        products: db.prepare('SELECT COUNT(*) AS count FROM products').get().count,
        users: db.prepare('SELECT COUNT(*) AS count FROM users').get().count,
        cartItems: db.prepare('SELECT COALESCE(SUM(quantity), 0) AS count FROM cart_items').get().count,
        lowStock: db.prepare('SELECT COUNT(*) AS count FROM products WHERE stock <= 3').get().count
      };
      return sendJson(res, 200, { stats });
    }

    if (req.method === 'GET' && url.pathname === '/api/admin/products') {
      return sendJson(res, 200, { products: listProducts(db) });
    }

    if (req.method === 'POST' && url.pathname === '/api/admin/products') {
      const valid = validateProductInput(await readBody(req));
      if (valid.error) return sendJson(res, 400, { error: valid.error });
      return sendJson(res, 201, { product: saveProduct(db, valid.product) });
    }

    const adminProductMatch = url.pathname.match(/^\/api\/admin\/products\/(\d+)$/);
    if (adminProductMatch && req.method === 'PUT') {
      const valid = validateProductInput(await readBody(req));
      if (valid.error) return sendJson(res, 400, { error: valid.error });
      try {
        return sendJson(res, 200, { product: saveProduct(db, valid.product, Number(adminProductMatch[1])) });
      } catch (error) {
        return sendJson(res, 404, { error: error.message });
      }
    }
    if (adminProductMatch && req.method === 'DELETE') {
      const result = db.prepare('DELETE FROM products WHERE id = ?').run(Number(adminProductMatch[1]));
      return result.changes
        ? sendJson(res, 200, { ok: true })
        : sendJson(res, 404, { error: 'A termék nem található.' });
    }

    if (req.method === 'GET' && url.pathname === '/api/admin/users') {
      const users = db.prepare('SELECT * FROM users ORDER BY created_at DESC, id DESC').all().map(publicUser);
      return sendJson(res, 200, { users });
    }

    const adminUserMatch = url.pathname.match(/^\/api\/admin\/users\/(\d+)$/);
    if (adminUserMatch && req.method === 'PATCH') {
      const body = await readBody(req);
      if (!['user', 'admin'].includes(body.role)) return sendJson(res, 400, { error: 'Érvénytelen szerepkör.' });
      if (Number(adminUserMatch[1]) === user.id && body.role !== 'admin') {
        return sendJson(res, 400, { error: 'A saját admin jogosultságodat nem veheted el.' });
      }
      const result = db.prepare('UPDATE users SET role = ? WHERE id = ?').run(body.role, Number(adminUserMatch[1]));
      return result.changes
        ? sendJson(res, 200, { ok: true })
        : sendJson(res, 404, { error: 'A felhasználó nem található.' });
    }
  }

  return sendJson(res, 404, { error: 'Nem található végpont.' });
}

function createServer(options = {}) {
  const db = options.db || openDatabase(options.dbPath);
  const server = http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url, 'http://localhost');
      if (url.pathname.startsWith('/api/')) return await handleApi(db, req, res, url);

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
  server.db = db;
  return server;
}

if (require.main === module) {
  const port = Number(process.env.PORT || 3000);
  createServer().listen(port, () => {
    console.log(`Lakberendezési webshop: http://localhost:${port}`);
    console.log('SQLite adatbázis: data/otthonpont.db');
  });
}

module.exports = { createServer, openDatabase };
