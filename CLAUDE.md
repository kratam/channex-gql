# Channex GraphQL API Gateway

## Projekt áttekintés

Ez egy GraphQL API gateway a Channex channel manager rendszerhez, ami Apollo Server-t használ Express.js-sel. A projekt egy köztes réteget biztosít a Channex REST API és a GraphQL kliensek között.

## Technológiai stack

- **GraphQL Server**: Apollo Server 3.x Express.js-sel
- **Node.js**: Express 4.x
- **GraphQL eszközök**:
  - @graphql-tools/load-files - fájl betöltés
  - @graphql-tools/merge - schema összefűzés
  - graphql-scalars - beépített scalar típusok (pl. JSON)
- **Data Source**: apollo-datasource-rest - REST API wrapper
- **Konfiguráció**: dotenv-yaml (.env.yaml)

## Könyvtárstruktúra

```
channex-gql/
├── index.js              # Apollo Server belépési pont
├── channex-ds.js         # Channex REST DataSource implementáció
├── types/               # GraphQL type definíciók (.graphql)
│   ├── shared.graphql   # Közös típusok (relationships, pagination, stb)
│   ├── property.graphql
│   ├── bookings.graphql
│   ├── channel.graphql
│   ├── rate_plan.graphql
│   ├── room_type.graphql
│   └── ...
├── resolvers/           # GraphQL resolver implementációk (.js)
│   ├── index.js        # Resolver összefűző
│   ├── property.js
│   ├── bookingRevision.js
│   ├── channel.js
│   └── ...
└── package.json
```

## Főbb funkciók

- **Szálláskezelés**: Properties, Room Types, Rate Plans
- **Foglaláskezelés**: Bookings, Booking Revisions
- **Channel integráció**: Különböző OTA platformok (Booking.com, Airbnb)
- **Üzenetkezelés**: Message handling
- **Árazás és korlátozások**: Availability, Restrictions
- **Felhasználók és csoportok**: User, Group management
- **Reviews**: Vendég értékelések kezelése

## API Autentikáció

- Channex API kulcs a `channex-api-key` HTTP header-ben
- Context-ben elérhető minden resolver számára

## GraphQL Schema konvenciók

- **Query prefix**: `ch_` (pl. ch_properties, ch_property)
- **Mutation prefix**: `ch_` (pl. ch_createProperty, ch_updateProperty)
- **Relationship-ek**: JSON:API szerű struktúra (data, type, id)
- **Pagination**: PaginationInput típus (page, limit)
- **Filter/Order**: JSON objektumok

## DataSource sajátosságok

- REST endpoint wrapper `channex-ds.js`-ben
- Automatikus dátum formátum javítás (hiányzó 'Z' hozzáadása)
- Előjeles string-float konverzió centben tárolt integerre (pl. "1.00" → 100,
  "-3.68" → -368). A nyers `raw_message` JSON-szövegén belüli összegek nem
  alakulnak át. Lemondásnál a Channex napi összege negatív is lehet; ne nullázd.
- Hétköznapi értékek kezelése (7 napos array)
- A booking és revision közös `BookingRevisionAttribs` típusa az `amount`,
  `ota_commission`, `payment_collect`, `payment_type` és `meta` mezőt is publikálja.
  Az `ota_commission` nullable centérték (REST pénzsztringből egy konverzió);
  a `meta` JSON, benne `payment_charge` már a REST-ben is cent (315 = 3,15 EUR).
  A `meta.amount_type` és `meta.cohost_payout` értelmezés nélkül megy tovább.
  Az alapértelmezett GraphQL-mezőfeloldás elég, nincs külön pénzkonverziós resolver.
  Hiányzó/null jutalék nem azonos az explicit 0-val.
- Booking raw message JSON parsing
- Reply.reply null érték javítás review-knál

## ⚠️ Deploy — KÉZI, nincs automatizmus

**A `main`-re pusholás önmagában NEM élesít semmit.** Ebben a repóban
nincs deploy-konfig: se Dockerfile, se `deploy` script. A GitHub Actions
CI kizárólag `npm ci` + `npm test` ellenőrzést futtat Node 22-n, nem élesít. Az `npm test` a válaszkonverzió, a GraphQL-revízió, a 429-kezelés,
a property-limit és a PII-mentes hibák regressziós tesztjeit futtatja. Aki azt hiszi, hogy a push kiviszi a változást, órákig fogja keresni,
miért a régi kód fut.

A szolgáltatás a **`mrz.guest.guru`** szerveren fut, **pm2** alatt. Élesítés:

2026-12-08 óta a `gg-thf` gépen fut (DigitalOcean ams3, IT-2146). A régi
`mrz.guest.guru` Lightsail-gépről költözött; az `mrz.guest.guru` ma CNAME a
`thf.guest.guru`-ra. A gépen nincs git-checkout: a kód a helyi, frissített
`main`-ről megy fel `rsync`-kel.

```bash
# 1. push a main-re — ettől még NEM történik semmi
git checkout main && git pull
# csak a gitben követett fájlok mennek fel (a helyi .env.yaml-t és társait nem viszi)
git ls-files -z | rsync -rlt --from0 --files-from=- ./ thf:/opt/mrz/channex-gql/
ssh thf 'cd /opt/mrz/channex-gql && chown -R mrz:mrz . && sudo -u mrz npm ci --omit=dev && systemctl restart channex-gql && systemctl is-active channex-gql'
ssh thf 'journalctl -u channex-gql -n 50 --no-pager'
```

| | |
| -- | -- |
| szerver | `ssh thf` (tailnet `gg-thf`, nyilvános IP `142.93.232.187`) |
| könyvtár | `/opt/mrz/channex-gql` (tulajdonos: `mrz`) |
| folyamat | systemd `channex-gql.service`, port 4000 |
| TLS + proxy | Caddy (`/etc/caddy/Caddyfile`) → `localhost:4000` |
| élő végpont | `https://channex.guest.guru/graphql` |

Ellenőrzés deploy után: `curl -s -X POST -H 'content-type: application/json'
--data '{"query":"{__typename}"}' https://channex.guest.guru/graphql` → 200.

⚠️ **Ugyanez a gép futtatja a VIZA THF-et is** (docker, `/opt/thf`). Ne
indítsd újra a gépet vagy a dockert a channex-deploy miatt; csak a
`channex-gql` szolgáltatást.

A gg3-functions GraphQL kliensként hívja ezt közvetlenül — **nem** Hasura remote
schema.

## Fejlesztési környezet

- GraphQL Playground elérhető development módban
- Introspection engedélyezett
- Port: 4000
- URL: http://localhost:4000/graphql

## Fontos megjegyzések

- A projekt Apollo Server 3.x-et használ (nem a legújabb verzió)
- REST DataSource pattern a Channex API integrációhoz
- Dinamikus fájl betöltés types és resolvers mappákból
- JSON scalar típus használata flexibilis objektumokhoz

## Séma nullability — válasz típusok kövessék a Channex valóságát

A Channex REST API opcionálisan ad vissza mezőket. Ha egy **válasz** típusban
non-null (`!`)-ként deklarálunk egy mezőt, amit a Channex elhagyhat, az egész
query elhasal: `Cannot return null for non-nullable field …`. Konkrét eset:
`BookingRevisionAttribs.arrival_date` / `departure_date` `LocalDate!` volt, de a
Channex bizonyos revisionökre (pl. inquiry / dátum nélküli foglalás) `null`-t ad
→ a teljes `getBookingRevision` megdőlt a gg3-functions revision-syncben.
Javítva: ezek a **válasz**-mezők most `LocalDate` (nullable).

> A `CreateBooking*Input` típusokban a `departure_date`/`arrival_date` MARAD
> non-null — küldéskor (booking létrehozás) tényleg kötelező. Csak a
> Channextől visszakapott válasz-típusokat lazítjuk.
