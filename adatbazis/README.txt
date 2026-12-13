OtthonPont - adatbázis

Az adatbázis első indításkor automatikusan létrejön forraskod/data/otthonpont.db néven.
A schema.sql fájl az SQLite táblák szerkezetét (products, product_colors, users, sessions, cart_items), a products.json fájl a kezdő termékadatokat tartalmazza.
Az alkalmazás futtatásához nem kell kézzel adatbázist létrehozni: a forraskod/server.js indításkor létrehozza a táblákat, és betölti a kezdő termékeket.
