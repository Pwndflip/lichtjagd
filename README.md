# Lichtjagd

AR-Lasertag als Web-App. Spielen: https://pwndflip.github.io/lichtjagd/

- `src/` Quellcode, `static/` Modelle, Icons und HTML, `docs/` fertige Seite (GitHub Pages)
- Bauen: `npm install && node build.mjs`, danach den Inhalt von `dist/` nach `docs/` kopieren
- Treffer: MediaPipe (Personen- und Körpererkennung) läuft auf dem Handy, dafür verlassen keine Bilder das Gerät
- Kill-Cam (abschaltbar): Beim Ausschalten gehen kleine Bilder der letzten 10 Sekunden direkt und verschlüsselt (WebRTC) nur an das Handy des Ausgeschalteten. Der beste Abschuss einer Runde geht am Ende genauso an alle im Raum. Sie liegen nur im Arbeitsspeicher und werden danach verworfen
- Mehrspieler: Handys verbinden sich direkt (WebRTC), Vermittlung und Ersatzweg verschlüsselt über öffentliche MQTT-Server (EMQX, HiveMQ)
- Waffen- und Handmodelle: TastyTony und DavidFischer auf Sketchfab, CC BY 4.0, Links in `static/credits.html`
