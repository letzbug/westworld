# Frank G’s Saloon

Ein begehbarer 3D-Western-Saloon mit selbstspielendem Klavier. Die Lochrolle läuft, Tasten und Hämmer bewegen sich genau zu den Tönen.

![Blick in den Saloon](vorschau.jpg)

## Auf GitHub Pages stellen

1. Neues Repository anlegen (öffentlich, wenn du den kostenlosen Tarif nutzt).
2. **Add file → Upload files** wählen und den **Inhalt** dieses Ordners hineinziehen, samt Unterordnern. `index.html` muss ganz oben im Repository liegen.
3. **Commit changes** drücken.
4. **Settings → Pages**: unter „Build and deployment“ die Quelle **Deploy from a branch** wählen, dann `main` und `/ (root)`, und speichern.
5. Nach ein, zwei Minuten steht der Saloon unter `https://DEINNAME.github.io/REPOSITORY/`.

Ein Doppelklick auf `index.html` am eigenen Rechner reicht nicht, der Browser blockiert dabei das Laden der Dateien. Die Seite braucht einen Webserver wie GitHub Pages.

## Bedienung

| Taste | Wirkung |
| --- | --- |
| Leertaste | Pause und weiter |
| ← → | vorige und nächste Rolle |
| 1 bis 8 | Kameraplätze |
| K | Filmkamera an und aus |
| N | Tag und Abend |
| F | Einfrieren |

Eigene MIDI-Dateien lassen sich unter „Rollen“ zur Notenrolle stanzen. Sie bleiben im Browser des Besuchers und werden nirgends hochgeladen.

Mit **Regal sichern** packst du alle eigenen Rollen in die Datei `Saloon-Regal.json`, mit **Regal laden** stellst du sie auf einem anderen Gerät oder unter einer anderen Adresse wieder ins Regal. Leg diese Datei nicht ins öffentliche Repository, wenn geschützte Stücke darin sind.

## Dateien

- `index.html`: Seite und Gestaltung
- `app.js`: Bedienung, Abspielen, Stanzmaschine
- `klang.js`: Klang und MIDI-Leser
- `saloon.js`, `saloon.json`: 3D-Szene
- `rollen.json`: die acht Rollen
- `bild/`, `licht/`: Oberflächen und berechnetes Licht
- `bibliothek/`, `schrift/`: three.js und Schriften, lokal

## Quellen

Siehe [LIZENZEN.md](LIZENZEN.md).
