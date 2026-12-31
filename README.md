# Lichtjagd

AR-Lasertag als Web-App. Spielen: https://pwndflip.github.io/lichtjagd/

- `src/` Quellcode, `static/` Modelle, Icons und HTML, `docs/` fertige Seite (GitHub Pages)
- Bauen: `npm install && node build.mjs`, danach den Inhalt von `dist/` nach `docs/` kopieren
- Treffer: MediaPipe (Personen- und Körpererkennung) läuft auf dem Handy, Kamerabilder werden nie gesendet
- Mehrspieler: verschlüsselte Nachrichten über öffentliche MQTT-Vermittler (EMQX, HiveMQ)
- Waffen- und Handmodelle: TastyTony und DavidFischer auf Sketchfab, CC BY 4.0, Links in `static/credits.html`
