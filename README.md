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
| `shithead.html`, `sh-*.js`, `sh-style.css` | Shithead |
| `glaskugel.html`, `gk-*.js`, `gk-style.css` | Glaskugel |
| `cambio.html`, `cb-*.js`, `cb-style.css` | Cambio |
| `admin.html` | Admin-Seite |
| `*-game.js` | Spiellogik (läuft nur auf dem Server) |
| `.assetsignore` | Sorgt dafür, dass nur die Webseiten-Dateien öffentlich sind |

## Lokal
```bash
npm install
npm run dev   # http://localhost:8787
npm test      # Regeltests aller drei Spiele
```
