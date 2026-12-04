# Terms: core words and industry pack words

Core display words that change with the org's industry pack (ADR 0170, release 6.0 plan section 3.4, work package G2). Core text will name a term with a token such as `{term:site}`; an org with the events industry pack sees today's word (Venue), and an org with no industry pack sees the core word (Site). Wire words never change: API names, table and column names, permission codes, phase codes such as `ADV` and URL slugs stay as they are.

Nothing reads these files yet. No catalog uses a term token and no rendered string has changed. The resolver and the catalog rewrites come in later work packages.

## Files

| File                                             | Holds                                                        |
| ------------------------------------------------ | ------------------------------------------------------------ |
| `packages/i18n/terms/core/<locale>.json`         | The core word for every term                                 |
| `packages/i18n/terms/events/<locale>.json`       | The events industry pack word for every term (today's words) |
| `packages/i18n/test/industry-pack-terms.test.ts` | Term file parity and the checks listed below                 |

The events files move to `industry-packs/events/terms/<locale>.json` when that workspace exists (plan section 3.1). Each locale is en-US or es-US, the launch locales. Write es-US with en-US.

## Format

Each file maps a term key to its forms. A term has the same forms in all four files, plus `gender` in es-US:

- `label` and `labelPlural`: the word at the start of a label, in sentence case (`Site`, `Sites`).
- `text` and `textPlural`: the word inside a sentence (`site`, `sites`). An acronym keeps its capitals (`BEO`).
- `short`, `shortPlural`, `shortText` and `shortTextPlural`: a shorter word for tight labels. Only `workforce` has them (Team, decision D5).
- `gender`: es-US only, `masculine` or `feminine`, for articles and agreement.

A mass noun repeats its singular as its plural (Workforce, Catering).

## Resolution order

An org override (`app.org_term_overrides`, later), then the org's primary industry pack, then core. An org with no primary pack, or whose primary pack is suspended, gets core words.

## The term list

Owner decision D5 (2026-12-04) fixed six terms; they are marked D5. The others are proposed core words: their events words are today's words, measured from the catalogs, and their core words still need the owner's review before any catalog uses them.

| Key                         | Core en-US                 | Events en-US          | Core es-US                    | Events es-US                   | Source   |
| --------------------------- | -------------------------- | --------------------- | ----------------------------- | ------------------------------ | -------- |
| `accessBadge`               | Access badge               | Credential            | Credencial de acceso          | Credencial                     | Proposed |
| `accessList`                | Access list                | Guest list            | Lista de acceso               | Lista de invitados             | Proposed |
| `callSheet`                 | Assignment sheet           | Call sheet            | Hoja de asignaciones          | Hoja de llamados               | Proposed |
| `changingRoom`              | Changing room              | Dressing room         | Vestidor                      | Camerino                       | Proposed |
| `client`                    | Client                     | Promoter              | Cliente                       | Promotor                       | Proposed |
| `closeout`                  | Closeout                   | Settlement            | Cierre                        | Liquidación                    | D5       |
| `contributor`               | Contributor                | Artist                | Colaborador                   | Artista                        | Proposed |
| `contributorRepresentative` | Contributor representative | Artist representative | Representante del colaborador | Representante de artista       | Proposed |
| `daySheet`                  | Daily brief                | Day sheet             | Resumen del día               | Hoja del día                   | Proposed |
| `holdingRoom`               | Holding room               | Green room            | Sala de espera                | Sala de espera                 | Proposed |
| `meals`                     | Meals                      | Catering              | Comidas                       | Catering                       | Proposed |
| `moveIn`                    | Move-in                    | Load-in               | Ingreso                       | Carga                          | Proposed |
| `moveOut`                   | Move-out                   | Load-out              | Salida                        | Descarga                       | Proposed |
| `occasion`                  | Project                    | Event                 | Proyecto                      | Evento                         | Proposed |
| `opening`                   | Opening                    | Doors                 | Apertura                      | Apertura de puertas            | Proposed |
| `operate`                   | Operate                    | Show                  | Operación                     | Show                           | D5       |
| `operatingDay`              | Operating day              | Show day              | Día de operación              | Día del show                   | Proposed |
| `operationsCaller`          | Operations caller          | Showcaller            | Responsable de llamados       | Quien llama el show            | Proposed |
| `partner`                   | Partner                    | Sponsor               | Socio                         | Patrocinador                   | Proposed |
| `partnership`               | Partnership                | Sponsorship           | Alianza                       | Patrocinio                     | Proposed |
| `preparation`               | Preparation                | Advance               | Preparación                   | Coordinación previa            | Proposed |
| `prepare`                   | Prepare                    | Advance               | Preparación                   | Avance                         | D5       |
| `projectsGroup`             | Projects                   | Production            | Proyectos                     | Producción                     | D5       |
| `projectType`               | Project type               | Event type            | Tipo de proyecto              | Tipo de evento                 | Proposed |
| `proofOfDelivery`           | Proof of delivery          | Proof of performance  | Comprobante de entrega        | Prueba de cumplimiento         | Proposed |
| `requirements`              | Requirements document      | Rider                 | Documento de requisitos       | Rider                          | Proposed |
| `runSheet`                  | Run sheet                  | Run of show           | Orden de ejecución            | Escaleta                       | Proposed |
| `serviceOrder`              | Service order              | BEO                   | Orden de servicio             | BEO                            | Proposed |
| `site`                      | Site                       | Venue                 | Sitio                         | Recinto                        | D5       |
| `systemsCheck`              | Systems check              | Soundcheck            | Prueba de sistemas            | Prueba de sonido               | Proposed |
| `teardown`                  | Teardown                   | Strike                | Desmontaje                    | Desmontaje                     | Proposed |
| `timeSlot`                  | Time slot                  | Set time              | Franja horaria                | Horario de presentación        | Proposed |
| `travelAndLodging`          | Travel and lodging         | Hospitality           | Viajes y alojamiento          | Hospitalidad                   | Proposed |
| `trialRun`                  | Trial run                  | Rehearsal             | Prueba general                | Ensayo                         | Proposed |
| `visitor`                   | Visitor                    | Guest                 | Visitante                     | Invitado                       | Proposed |
| `workArea`                  | Work area                  | Stage                 | Área de trabajo               | Escenario                      | Proposed |
| `workforce`                 | Workforce (short: Team)    | Crew (short: Crew)    | Personal (short: Equipo)      | Equipo técnico (short: Equipo) | D5       |
| `workforceMember`           | Team member                | Crew member           | Integrante del personal       | Miembro del equipo             | Proposed |

## Glossary

The Google Translate glossary (`packages/i18n/translation/glossary.csv`) is keyed to these terms:

- venue, recinto: the events industry pack word for the term `site`. Core text says site, sitio.
- settlement, liquidación: the events industry pack word for the term `closeout`. Core text says closeout, cierre.
- workforce, personal: the core word for the term `workforce`. The events industry pack says crew.

The glossary only guides machine translation; the term files decide what an org sees.

## Checks

`packages/i18n/test/industry-pack-terms.test.ts` checks that:

- core and events have the same term keys in en-US and es-US, and every term has the same forms in all four files;
- every es-US term has a gender, and no en-US term has one;
- every value is non-empty, trimmed, and free of ICU braces and em dashes;
- the D5 terms carry exactly the owner's words;
- the events words equal today's catalog words where a catalog key already shows them (for example the Production nav group, the Show act, the Advance phase and the Venues page);
- no core word is a live-events term;
- this page lists every term key, and the glossary carries the rows above.

## The boundary registry

`packages/schemas/industry-pack-boundary/terms.yaml` (work package G5) lists the live-events words that must not appear in core, as patterns on names and on text. Each pattern names the term key above whose core word replaces it. The same file holds the occasion rule for "event" and the naming rule for "pack". `wire-allowlist.yaml` next to it lists the names frozen in API v1 that keep an events word, each with its neutral meaning. The gates B1 and B2 read both files; `packages/schemas/test/industry-pack-boundary` checks them, and checks that no core word above matches any pattern.
