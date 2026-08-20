# Resights (simpel version)

En letvægts-klon af ejendomsdataplatformen [Resights](https://resights.dk) bygget i ren HTML, CSS og JavaScript — uden build-step og uden afhængigheder.

## Kør den

Åbn `index.html` direkte i browseren, eller start en lokal server:

```bash
python3 -m http.server 8000
# åbn http://localhost:8000/resights/
```

## Hvad er med

| Side | Rute | Indhold |
| --- | --- | --- |
| Forside | `#/` | Hero med fritekstsøgning, hurtigsøgninger, feature-oversigt |
| Søgning | `#/search?q=…` | Søgning på adresse, postnummer, by, matrikel, BFE, ejer og CVR + filtre på type og kommune |
| Ejendom | `#/ejendom/:id` | Nøgletal, handelshistorik, lejere, ejerforhold, BBR-data og kortudsnit |
| Marked | `#/market` | Kvadratmeterpriser pr. kommune og seneste handler |
| Priser | `#/pricing` | Tre abonnementsniveauer |

## Filer

- `index.html` – sidestruktur, topbar og footer
- `styles.css` – design (navy/blå palet, responsivt layout)
- `app.js` – hash-router, søgelogik og rendering af alle sider
- `data.js` – fiktive eksempeldata for 6 ejendomme

## Data

Alle data i `data.js` er opdigtede eksempeldata. I en rigtig version hentes de fra offentlige registre
(BBR, Tingbogen, Ejendomsvurderinger, CVR) — udskift `PROPERTIES` og `search()` med API-kald.
