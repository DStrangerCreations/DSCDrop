# DSC Drop

Stuur bestanden en tekst tussen je telefoon en je pc via een QR-code. **Rechtstreeks van apparaat naar apparaat**, versleuteld, zonder account en zonder dat er iets op een server terechtkomt.

**Live:** https://dscdrop.web.app

## Hoe het werkt
1. Open DSC Drop op je pc: je krijgt een QR-code.
2. Scan die met de camera van je telefoon.
3. Sleep, plak of kies bestanden (of typ tekst) op het ene apparaat; ze verschijnen op het andere.

## Privacy en beveiliging
- **Bestanden gaan direct tussen de apparaten** via WebRTC (peer-to-peer) en zijn onderweg versleuteld (DTLS). Ze komen nooit op een server.
- **Ook de verbindingsgegevens zijn versleuteld.** De link in de QR-code ziet er zo uit: `https://dscdrop.web.app/#<kamer>.<sleutel>`. Alles na de `#` stuurt een browser nooit naar een server. De AES-256-GCM-sleutel bestaat dus alleen in de QR-code en op je twee apparaten; Firestore ziet alleen onleesbare tekst.
- **Kortstondig:** een "kamer" in Firestore verloopt na 10 minuten en wordt verwijderd zodra de apparaten verbonden zijn. De beveiligingsregels dwingen af dat er per kamer precies één antwoord kan komen en dat kamers niet op te vragen zijn als lijst.
- **Wantrouwig ontvangen:** alles wat binnenkomt wordt gecontroleerd. Bestandsnamen worden ontdaan van paden (`../../`), ontvangen bestanden worden alleen als download aangeboden en nooit automatisch geopend, en tekst wordt nooit als HTML getoond.
- Strenge beveiligingsheaders (CSP, HSTS, geen iframes).
- De Firebase-sleutel in de code is geen geheim (zo werkt Firebase op het web). Hij is in Google Cloud beperkt tot de Firestore-API en tot dscdrop.web.app, zodat hij niet voor andere Firebase-diensten te misbruiken is. Firestore zelf wordt beschermd door de beveiligingsregels in `firestore.rules`.

**Reserveroute (relay):** lukt een directe verbinding niet (bijvoorbeeld de ene op wifi en de andere op de kabel, of een streng bedrijfs- of schoolnetwerk), dan gaat de verbinding via een gratis TURN-relay van Metered (500 MB per maand; is dat op, dan valt DSC Drop terug op alleen directe verbindingen). Die stuurt alleen de al versleutelde pakketjes door: hij kan de bestanden niet lezen en slaat niets op. Werkt de directe route wel, dan wordt de relay niet gebruikt.

## Techniek
Vite + TypeScript zonder framework, Firebase (alleen Firestore, voor het "voorstellen" van de apparaten), WebRTC-datachannels, Web Crypto (AES-GCM), `qrcode`. Tweetalig (standaard Engels, met een NL-knop) met licht en donker thema.

| Bestand | Inhoud |
|---|---|
| `src/crypto.ts` | Sleutels, versleutelen, uitnodigingslinks |
| `src/signaling.ts` | De kortstondige Firestore-kamer |
| `src/peer.ts` | WebRTC-verbinding, verzenden met tegendruk (*backpressure*) en ontvangen |
| `src/ice.ts` | STUN-servers en de TURN-relay als reserveroute || `src/protocol.ts` | Berichten op het datakanaal en de controle daarvan |
| `src/main.ts` | De schermen en de lijst met overdrachten |

## Ontwikkelen
```powershell
npm install
npm run dev     # http://localhost:5173
npm test        # vitest
npm run build   # typecheck + productiebuild naar dist/
```

## Deployen
```powershell
firebase deploy --only firestore:rules --account HBLegandary@live.nl
npm run build
firebase deploy --only hosting --account HBLegandary@live.nl
```
---

© 2026 DStrangerCreations. De code staat openbaar om te bekijken; hergebruik is niet toegestaan zonder toestemming.
