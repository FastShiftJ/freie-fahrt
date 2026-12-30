# Freie Fahrt

3D-Fahrspiel mit offener Welt. `index.html` im Browser öffnen, kein Server nötig.

- `js/world.js` Insel, Straßen, Kollisionskörper
- `js/specs.js` Fahrzeugdaten (Gewicht, Motor, Federung, Reifen)
- `js/physics.js` Fahrphysik mit 480 Hz
- `js/look.js` Texturen, Atmosphäre, Fernschatten, Shader-Bausteine
- `js/blech.js` weiche Karosserie: Knoten-Feder-Gitter für Verformungen (nur Optik)
- `js/cars.js` Fahrzeugmodelle mit gefasten Kanten, Relief, Glas und Innenraum
- `js/flora.js` Bäume, Gras, Felsen
- `js/scene.js` Gelände mit Verschiebung, Himmel, Wasser, Straßen, Gebäude
- `js/post.js` Spiegelung, Dunst, Umgebungsverschattung, Bewegungsunschärfe, Tonwerte
- `js/fx.js` Partikel, Reifenspuren, Gegenstände, Klang
- `js/traffic.js` Verkehr
- `js/main.js` Steuerung, Kamera, Anzeigen, Menü

Verwendet three.js r159 (MIT, siehe `vendor/three-LICENSE.txt`).

Texturen in `tex/`: teils selbst berechnet, teils aus CC0-Fotos von Poly Haven und ambientCG (über das npm-Paket `aframe-enviropacks`). `tools/texturen.py` erzeugt sie neu. Danach `tools/einbetten.py` ausführen: Es legt die `.js`-Fassungen an, die einspringen, wenn der Browser Bilddateien nicht auslesen darf.
