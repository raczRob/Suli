# OtthonPont – Lakberendezési webshop

Egyszerű, beadható webshop demó lakberendezési tárgyakkal. A vásárlási folyamat a kosárig tart, valós fizetési megoldást nem tartalmaz.

## Funkciók

- Reszponzív webes megjelenés
- 12 lakberendezési termék képpel, árral, értékeléssel és leírással
- Keresés, kategóriaszűrés és ár/értékelés szerinti rendezés
- Termékrészletező felület
- Színválaszték minden terméknél
- Mennyiségválasztás
- Kosár: hozzáadás, mennyiség módosítása, törlés, végösszeg számítása
- Node.js backend REST API-val
- Automatizált API-tesztek

## Technológiák

- HTML, CSS, JavaScript
- Node.js beépített HTTP-szerver
- JSON termékadatbázis (`data/products.json`)
- Node.js beépített tesztelő (`node --test`)

Külső csomag telepítése nem szükséges.

## Indítás

```bash
node server.js
```

Ezután nyisd meg böngészőben:

```text
http://localhost:3000
```

Másik port használata:

```bash
PORT=8080 node server.js
```

## Tesztek

```bash
npm test
```

## API végpontok

| Metódus | Végpont | Leírás |
|---|---|---|
| GET | `/api/products` | Terméklista, opcionális `search`, `category`, `sort` paraméterekkel |
| GET | `/api/products/:id` | Egy termék adatai |
| GET | `/api/categories` | Kategóriák listája |
| GET | `/api/cart` | Aktuális kosár lekérése |
| POST | `/api/cart/items` | Termék kosárba tétele színnel és mennyiséggel |
| PATCH | `/api/cart/items` | Kosárban lévő mennyiség módosítása |
| DELETE | `/api/cart/items` | Termék törlése a kosárból |

A kosarakat a kliens által küldött `x-cart-id` fejléc különbözteti meg. A kosár adatai a szerver memóriájában tárolódnak, ezért a szerver újraindításakor törlődnek.

## Projekt szerkezete

```text
lakberendezes-webshop/
├── data/
│   └── products.json
├── public/
│   ├── index.html
│   ├── styles.css
│   └── app.js
├── test/
│   └── api.test.js
├── package.json
├── README.md
└── server.js
```

## Továbbfejlesztési lehetőségek

- Felhasználói regisztráció és bejelentkezés
- Valódi adatbázis, például SQLite vagy PostgreSQL
- Rendelés leadása és rendelési előzmények
- Admin felület termékek kezeléséhez
- Fizetési szolgáltató integrációja
