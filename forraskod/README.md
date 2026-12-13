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
- Felhasználói regisztráció, bejelentkezés és kijelentkezés
- Admin felület statisztikákkal, termékkezeléssel és felhasználói szerepkörökkel
- Valódi SQLite adatbázis termékekkel, színekkel, felhasználókkal, munkamenetekkel és kosarakkal
- Node.js backend REST API-val
- Automatizált API-tesztek

## Technológiák

- HTML, CSS, JavaScript
- Node.js beépített HTTP-szerver
- SQLite adatbázis Node.js beépített `node:sqlite` moduljával
- Kezdő termékadatok: `data/products.json` (első indításkor kerülnek az adatbázisba)
- Node.js beépített tesztelő (`node --test`)

Külső csomag telepítése nem szükséges, de Node.js 22.5 vagy újabb verzió kell.

Az adatbázis első indításkor automatikusan létrejön itt:

```text
data/otthonpont.db
```

## Felhasználók és admin

Regisztrálni a weboldal fejlécében lévő **Bejelentkezés** gombbal lehet, a felugró ablakban a **Regisztráció** fülön.

Demó admin fiók:

```text
Email: admin@otthonpont.hu
Jelszó: Admin123!
```

Admin bejelentkezés után a fejlécben megjelenik az **Admin** gomb. Az admin felületen:

- statisztikák láthatók,
- új termék hozható létre,
- meglévő termék szerkeszthető vagy törölhető,
- a regisztrált felhasználók szerepköre módosítható.

A demó admin jelszavát éles használat előtt meg kell változtatni. Saját admin fiók az első indítás előtt környezeti változókkal is megadható:

```bash
ADMIN_EMAIL=admin@example.hu ADMIN_PASSWORD='ErosJelszo123!' node server.js
```

A jelszavak nem nyers formában tárolódnak: a rendszer sózott `scrypt` hash-t ment az adatbázisba. A bejelentkezési munkamenetek HttpOnly cookie-val működnek.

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
| POST | `/api/auth/register` | Felhasználói regisztráció |
| POST | `/api/auth/login` | Bejelentkezés |
| POST | `/api/auth/logout` | Kijelentkezés |
| GET | `/api/auth/me` | Bejelentkezett felhasználó adatai |
| GET | `/api/admin/stats` | Admin statisztikák |
| GET/POST | `/api/admin/products` | Termékek listázása és létrehozása adminnal |
| PUT/DELETE | `/api/admin/products/:id` | Termék módosítása vagy törlése adminnal |
| GET | `/api/admin/users` | Felhasználók listázása adminnal |
| PATCH | `/api/admin/users/:id` | Felhasználói szerepkör módosítása adminnal |

Vendégként a kosarat a kliens által küldött `x-cart-id` fejléc különbözteti meg, bejelentkezve a felhasználóhoz kötődik. A kosár adatai SQLite adatbázisban tárolódnak, ezért szerver-újraindítás után is megmaradnak.

## Adatbázis táblák

- `products` – termékek
- `product_colors` – termékek színváltozatai
- `users` – regisztrált felhasználók és szerepkörök
- `sessions` – bejelentkezési munkamenetek
- `cart_items` – kosár tételek

## Projekt szerkezete

```text
lakberendezes-webshop/
├── data/
│   ├── otthonpont.db        # futáskor jön létre, Gitbe nem kerül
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

- Rendelés leadása és rendelési előzmények
- Emailes jelszó-visszaállítás
- Képfeltöltés admin felületről
- Fizetési szolgáltató integrációja
