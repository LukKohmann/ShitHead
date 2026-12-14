# Shithead 💩

Das Kartenspiel für 2–6 Spieler im Browser. Läuft komplett auf Cloudflare (Workers + Durable Objects), im Free-Plan kostenlos.

## Regeln (so wie eingebaut)
- 52 Karten. Jeder bekommt 3 verdeckte, darauf 3 offene Karten und 3 auf die Hand. Vor dem Start dürfen Handkarten mit den offenen getauscht werden („Bereit“ drücken, wenn fertig).
- Gelegt wird gleich oder höher (Ass ist am höchsten). Mehrere gleiche Karten dürfen zusammen gelegt werden.
- Solange der Nachziehstapel reicht, wird nach dem Zug auf 3 Handkarten aufgefüllt.
- Wer nicht legen kann, nimmt den ganzen Stapel auf – dann ist der Nächste dran.
- Reihenfolge: Hand → offene Karten (wenn Nachziehstapel leer) → verdeckte Karten (blind; passt die Karte nicht, kommt sie mit dem Stapel auf die Hand).
- Sonderkarten (Standard, vom Gastgeber in der Lobby unter „Sonderkarten einstellen“ frei änderbar – jede Karte bekommt eine Funktion und einen An/Aus-Schalter):
  **2** Neustart · **3** unsichtbar · **7** Nächster muss 7 oder niedriger · **8** Nächster setzt aus (auch bei mehreren nur einer) · **9** Richtungswechsel (zu zweit: nochmal dran) · **10** verbrennt den Stapel, nochmal dran · **4 gleiche** hintereinander verbrennen (abschaltbar).
- **Doppeltes Deck** (ebenfalls im Sonderkarten-Menü): 104 statt 52 Karten, jede Karte 8×. Empfehlenswert ab 5 Spielern.
- Mehrere gleiche Karten: Antippen wählt automatisch alle gleichen aus. Handkarten lassen sich seitlich ziehen, um sie umzusortieren („Auto-Sortieren“ stellt die Standard-Sortierung wieder her).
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
