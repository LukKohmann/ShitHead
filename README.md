# Kacki Royal 👑💩

Euer Spieletisch im Browser: **Shithead**, **Glaskugel** und **Cambio** – mit gemeinsamen Konten (Name + 4-stellige PIN), Profilbildern und einer Bilanz für jede Besetzung. Läuft komplett auf Cloudflare (Workers + Durable Objects), im Free-Plan kostenlos.

## So funktioniert's
1. Startseite öffnen, Spiel antippen, Name + PIN eingeben → **Tisch eröffnen**.
2. Einladungslink teilen. Wer den Link öffnet, meldet sich mit Name + PIN an und sitzt am Tisch.
3. Oder auf der Startseite den **Code** eingeben. Der erste Buchstabe verrät das Spiel: **S**… Shithead, **G**… Glaskugel, **C**… Cambio.

## Konten
- Jeder Name ist ein Konto (Groß-/Kleinschreibung egal). Beim ersten Mal wählt man eine PIN, danach gibt man sie bei jedem Tisch ein. Wer nur kurz die Verbindung verliert, kommt ohne PIN wieder rein.
- Gleicher Name auf einem anderen Gerät = Platz übernehmen (auch mitten im Spiel). Das alte Gerät landet wieder auf der Startseite.
- Nach 5 falschen PINs ist der Name 10 Minuten gesperrt.
- Profilbilder für Raffi, Lauren, Demi und Lukas gibt es in allen Spielen.

## Shithead in 3D
Shithead startet in einer 3D-Ansicht aus der Ich-Perspektive: runder Tisch, Avatare mit Profilfoto, Karten fliegen von den Mitspielern auf den Stapel, Verbrennen mit Funken, Aufnehmen mit Wackler, und am Ende wird der Shithead per Toilette weggespült. Bedienung: Karte antippen (nochmal tippen = legen) oder nach oben wischen. Ton und Umschalter auf 2D gibt es oben bzw. im Menü (☰). Geräte ohne 3D-Unterstützung bekommen automatisch die 2D-Ansicht.

## Winter-Special (24.–27. Dezember)
Läuft automatisch nur vom 24. bis 27.12. (deutsche Zeit), danach ist alles wieder normal. Zum Ausprobieren an anderen Tagen: `?winter=1` an die Adresse hängen, mit `?winter=0` wieder aus.
- Startseite: Schneefall (Schnee bleibt unten liegen, Wischen erzeugt Wind), Lichterkette, Herz halb Österreich/halb Deutschland zwischen den beiden Flaggen, „Frohe Weihnachten!“. Herz antippen = Herzchen + Glöckchen. Schneemann antippen = er winkt, sagt was und spielt Jingle Bells. Irgendwo in den Hintergrund tippen = er wirft einen Schneeball dorthin.
- In allen Spielen: leiser Schneefall, in 3D tragen alle Weihnachtsmützen.
- Shithead: Wer den Stapel aufnehmen muss, kriegt einen Schneeball ab – in 3D wirft ihn der Schneemann am Tisch (bei dir selbst: „PLATSCH!“ auf den Bildschirm), in 2D fliegt er auf den Platz.

## Glaskugel und Cambio in 3D
**Glaskugel:** Wahrsager-Tisch mit schwebender Glaskugel, die in der Trumpffarbe leuchtet und beim Stich in der Farbe des Gewinners aufblitzt. Gespielte Karten fliegen von den Avataren auf den Tisch, gewonnene Stiche wandern als Stapel zum Gewinner. In Runde 1 schwebt die Karte der anderen über ihrem Kopf, die eigene ist ein „?“. Bombe explodiert, Drache speit Feuer, Fee glitzert. Am Ende bekommt der Sieger eine Krone.
**Cambio:** Grüner Filztisch, jeder hat seine Karten vor sich. Stapel oder Ablage antippen, die gezogene Karte auf eine eigene Karte oder die Ablage wischen. Beim Anschauen kippt die Karte zu dem, der schaut. Tausche fliegen sichtbar über den Tisch. Bei „Cambio!“ glüht der Tisch rot. Am Rundenende wird reihum aufgedeckt, der Sieger bekommt einen Pokal.
In beiden Spielen: 2D/3D im Menü (☰), Ton oben rechts. Zuschauer sehen die 2D-Ansicht.
Technik: [Three.js](https://threejs.org) (MIT-Lizenz, `three.module.min.js` + `three.core.min.js`, siehe `THREE-LICENSE.txt`).

## Bilanz pro Besetzung
Jede genaue Spielerkombination hat ihre eigene Bilanz – pro Spiel:
| Spiel | Was gezählt wird |
|---|---|
| Shithead | wie oft jemand welcher **Platz** war – Letzter = 💩 **Kaki** |
| Glaskugel | jede fertige Partie: **Siege** (meiste Punkte), Ø Punkte, Rekord |
| Cambio | jede Runde: **Siege** (wenigste Punkte), Ø Punkte, beste Runde |

Zu sehen in der Lobby, am Ende einer Runde/Partie, im Menü unter „Bestenliste“ und auf der Startseite (Name eintippen). Zurücksetzen geht nur **einstimmig**: alle am Tisch tippen „Für Neustart stimmen“.

## Admin-Seite (PIN vergessen)
`/admin` – mit dem Secret **`ADMIN_KEY`** (Cloudflare → Worker *shithead* → Settings → Variables and Secrets). Dort: alle Namen mit PIN, neue PIN setzen, Bilanzen zurücksetzen oder löschen.

## Online stellen
Läuft im Cloudflare-Worker **`shithead`** (der Name muss so bleiben – dort liegen Konten, PINs und Kakis). Alle Dateien ins GitHub-Repo *ShitHead* hochladen, Cloudflare baut automatisch. Build command leer, Deploy command `npx wrangler deploy`.

## Dateien
| Datei | Inhalt |
|---|---|
| `index.html`, `hub.js`, `hub.css` | Startseite Kacki Royal |
| `account.js` | Gemeinsame Konten, Profilbilder, Anmeldefelder, Bilanz-Anzeige |
| `index.js` | Cloudflare Worker: Tische aller Spiele + zentrale Registry (Konten & Bilanzen) |
| `shithead.html`, `sh-*.js`, `sh-style.css` | Shithead (`sh-3d.js` = 3D-Ansicht) |
| `winter.js`, `xmas-3d.js` | Winter-Special: Schnee, Schneebälle, Glöckchen, Schneemann & Mützen in 3D |
| `kr-3d.js` | Gemeinsamer 3D-Unterbau für Glaskugel und Cambio (Tisch, Avatare, Karten, Effekte, Ton) |
| `three.module.min.js`, `three.core.min.js` | 3D-Bibliothek Three.js |
| `glaskugel.html`, `gk-*.js`, `gk-style.css` | Glaskugel (`gk-3d.js` = 3D-Ansicht) |
| `cambio.html`, `cb-*.js`, `cb-style.css` | Cambio (`cb-3d.js` = 3D-Ansicht) |
| `admin.html` | Admin-Seite |
| `*-game.js` | Spiellogik (läuft nur auf dem Server) |
| `.assetsignore` | Sorgt dafür, dass nur die Webseiten-Dateien öffentlich sind |

## Lokal
```bash
npm install
npm run dev   # http://localhost:8787
npm test      # Regeltests aller drei Spiele
```
