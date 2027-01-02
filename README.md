# Schiffsradar

Live-Schiffskarte für den Browser: https://olgithu.github.io/schiffsradar/

Läuft ohne Konto und ohne Schlüssel. `schiffsradar.html` lässt sich auch direkt vom Computer öffnen.

**Datenquellen**
- Open Waters AIS: Kanaren und weltweit, soweit Empfänger in Reichweite sind (seit 1. Januar 2027 ohne AISHub, auf den Kanaren daher vor allem Lanzarote und Fuerteventura). Kostenlos nur für nicht kommerzielle Nutzung.
- Fintraffic / digitraffic.fi: nördliche Ostsee (CC BY 4.0).
- Autoridad Portuaria de Santa Cruz de Tenerife, offene Daten: Schiffe in den Häfen von Teneriffa, La Palma, La Gomera und El Hierro. Die Liste nennt nur den Liegeplatz, die Position auf der Karte ist daher ungefähr.
- Häfen: NGA World Port Index (Pub 150) und UN/LOCODE. Seewegenetz: Paket `searoute-js` (MIT).
- Open-Meteo (Seegang), OpenFreeMap und OpenStreetMap (Karte), OpenSeaMap (Seezeichen).

Nicht zur Navigation geeignet: AIS-Daten sind lückenhaft und verzögert.

Ändern: Quellen in `src/`, danach `npm install` und `npm run build`.
