OtthonPont lakberendezési webshop
Csapat: Bélecki Zsolt, Rácz Róbert, Szilasy Botond György (64/26T)

Mappaszerkezet:
- adatbazis/ - az SQLite adatbázis szerkezete (schema.sql), a kezdő termékadatok (products.json) és magyarázat (README.txt)
- dokumentum/ - a vizsgaremek dokumentációja PDF formátumban
- forraskod/ - az alkalmazás forráskódja (server.js, public/, test/, data/)
- prezentacio/ - a projektbemutató prezentáció PPTX formátumban
- telepito_portable/ - hordozható csomag (otthonpont-portable.zip)
- readme.txt - ez a fájl

Indítás:
Node.js 22.5 vagy újabb szükséges.
cd forraskod
node server.js
Majd böngészőben: http://localhost:3000

Teszt:
cd forraskod && npm test

Demo admin (a forraskod/README.md alapján):
E-mail: admin@otthonpont.hu
Jelszó: Admin123!
