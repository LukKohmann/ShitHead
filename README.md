# Shithead 💩

Das Kartenspiel für 2–4 Spieler im Browser. Läuft komplett auf Cloudflare (Workers + Durable Objects), im Free-Plan kostenlos.

## Regeln (so wie eingebaut)
- 52 Karten. Jeder bekommt 3 verdeckte, darauf 3 offene Karten und 3 auf die Hand. Vor dem Start dürfen Handkarten mit den offenen getauscht werden („Bereit“ drücken, wenn fertig).
- Gelegt wird gleich oder höher (Ass ist am höchsten). Mehrere gleiche Karten dürfen zusammen gelegt werden.
- Solange der Nachziehstapel reicht, wird nach dem Zug auf 3 Handkarten aufgefüllt.
- Wer nicht legen kann, nimmt den ganzen Stapel auf – dann ist der Nächste dran.
- Reihenfolge: Hand → offene Karten (wenn Nachziehstapel leer) → verdeckte Karten (blind; passt die Karte nicht, kommt sie mit dem Stapel auf die Hand).
- **2** geht immer, danach geht alles · **3** geht immer, ist unsichtbar · **7** der Nächste muss 7 oder niedriger · **8** der Nächste setzt aus (auch bei mehreren 8en nur einer) · **10** geht immer, verbrennt den Stapel, nochmal dran · **4 gleiche** hintereinander verbrennen ebenfalls.
- Nach einer 10 / einem Vierling legt man erst nochmal, dann wird nachgezogen.
- Gespielt wird, bis nur noch einer Karten hat: der Shithead. Er fängt die nächste Runde an.

## Online stellen (einmalig)
1. Neues, leeres GitHub-Repo anlegen (z. B. `Shithead`).
2. Alle Dateien aus diesem Ordner hochladen – auch die versteckten `.assetsignore` und `.gitignore` (im Finder mit Cmd + Shift + Punkt einblenden).
3. Cloudflare → Workers & Pages → Create application → Repo importieren.
4. Worker-Name: **`shithead`** (muss zu `wrangler.jsonc` passen). Build command leer, Deploy command `npx wrangler deploy`.
5. Fertig: `https://shithead.<dein-name>.workers.dev`

## Dateien
| Datei | Inhalt |
|---|---|
| `cards.js` | Regeln & Sonderkarten (was wann gelegt werden darf) |
| `game.js` | Spiellogik (läuft nur auf dem Server – niemand sieht fremde Handkarten) |
| `index.js` | Cloudflare Worker + Durable Object (ein Objekt pro Tisch) |
| `app.js`, `cardart.js`, `index.html`, `style.css` | Browser-Oberfläche |
| `.assetsignore` | Sorgt dafür, dass nur die Webseiten-Dateien öffentlich sind |

## Lokal
```bash
npm install
npm run dev   # http://localhost:8787
npm test      # Regeltests mit hunderten simulierten Runden
```
