# ADR 0022: Module Migration Ranges and Late Slots

- Status: Accepted (amends ADR 0004)
- Date: 2026-10-14
- Decider: Orchestrator

## Context

ADR 0004 gave all domain schema to A03 (0300 to 0499). In Wave 3 every module agent needs its own tables, lifecycles, RPCs and events. Routing all of them through one agent made it a bottleneck for the whole wave. Module migrations also run before A28's engagements (0700), so a module column that references `app.engagements` fails on a fresh reset.

## Decision

1. **Module ranges.** Each module agent owns ten migration numbers:

   | Agent | Range        |
   | ----- | ------------ |
   | A07   | 0400 to 0409 |
   | A08   | 0410 to 0419 |
   | A09   | 0420 to 0429 |
   | A10   | 0430 to 0439 |
   | A11   | 0440 to 0449 |
   | A12   | 0450 to 0459 |
   | A13   | 0460 to 0469 |
   | A14   | 0470 to 0479 |
   | A15   | 0480 to 0489 |
   | A16   | 0490 to 0499 |

   A03 keeps 0300 to 0399. In its range, a module agent may add tables, columns, lifecycles, RPCs, domain event types and triggers, realtime publication entries, and storage buckets for its module. It may `create or replace` an A03 function its module depends on, if pgTAP shows A03's tests still pass.

2. **Late slots.** References to tables created in a later range go in a late slot that runs after every range:

   | Agent | Late slot    |
   | ----- | ------------ |
   | A03   | 0940 to 0949 |
   | A07   | 0950 to 0954 |
   | A08   | 0955 to 0959 |
   | A09   | 0960 to 0964 |
   | A10   | 0965 to 0969 |
   | A11   | 0970 to 0974 |
   | A12   | 0975 to 0979 |
   | A13   | 0980 to 0984 |
   | A14   | 0985 to 0989 |
   | A15   | 0990 to 0994 |
   | A16   | 0995 to 0999 |

   The orchestrator keeps 0900 to 0939 for contract corrections and generated plan seeds (ADR 0018).

3. **Shared-stack testing.** An agent without its own stack tests migrations against the shared stack inside one transaction that rolls back. The orchestrator runs a full reset before each merge.

## Consequences

- Schema requests no longer queue behind one agent.
- A31 (views, help and support) owns 0640 to 0649, the end of A19's original 0600 to 0649 integration range; A19 keeps 0600 to 0639.
- `api_external` projections still belong to A28. Views over late-slot columns go in A28's post-late range, 1000 to 1009, which sorts after 0999 as text and as a number.

## Amendment (2026-10-16): post-late ranges

Follow-up agents that need tables from every module range take blocks after A28's 1000 to 1009:

| Agent | Range        | Scope                                                         |
| ----- | ------------ | ------------------------------------------------------------- |
| A29   | 1010 to 1014 | Workforce late slot                                           |
| A32   | 1020 to 1029 | Gateway and Compass follow-up, including `api_external` views |
| A33   | 1030 to 1039 | Platform workflow: approvals, trash, templates, state labels  |

A32 adds `api_external` views in its own range because A28 is complete; the projection rules in ADR 0019 still apply.

## Amendment (2026-10-17): orchestrator integration range

Fixes that join two agents' work after both have merged (for example A43's individual payees and A44's invoice notifications) take numbers 1190 to 1199, so they sort after every agent range in use.

## Amendment (2026-10-18): A45 and A47

A45 (Continue on another device and push approval) takes 1140 to 1144. A47 (gate audit fixes) takes 1150 to 1154.

## Amendment (2026-10-19): A49, A50 and A51

A49 (generated document templates, gate 19) takes 1160 to 1164. A50 (API contract handlers, gate 5) takes 1170 to 1179. A51 (Playbook field targets and cognitive load) takes 1180 to 1184. A48 (route JavaScript) has no range.

## Amendment (2026-10-19): A52 to A55

A52 (unbuilt spec features: legal entities, IP allow-list, access reviews, break-glass, project shares, blocks, multiple project roles) takes 1200 to 1219. A54 (invariant traceability and security fixes) takes 1220 to 1229. A53 (core-screen visual baselines) and A55 (release tooling) have no range.

## Amendment (2026-10-19): A56 to A58

A56 (canon rulings, decision 25) takes 1230 to 1239. A57 (platform decisions: ClamAV, licenses, Spanish, .xls) takes 1240 to 1249. A58 (plan pricing, decision 18) takes 1250 to 1259.

## Amendment (2026-10-20): A60 to A73

A62 takes 1260 to 1264, A63 1265 to 1269, A64 1270 to 1274, A61 1275 to 1279, A65 1280 to 1289, A66 1290 to 1294, A69 1295 to 1299, A70 1300 to 1304, A71 1305 to 1309, A72 (Google sign-in) 1310 to 1314 and A73 (machine translation) 1315 to 1319. A60, A67 and A68 have no range.

## Amendment (2026-10-20): A74 to A82 and a second orchestrator block

A76 (settings enforcement) takes 1320 to 1329, A77 (authentication and step-up) 1330 to 1339, A78 (work details) 1340 to 1349, A79 (org lifecycle) 1350 to 1359, A80 (push, SMS and notification registry) 1360 to 1369, A81 (navigation and keyboard) 1370 to 1379 and A82 (compliance flows) 1380 to 1389. A74 and A75 have no range. The orchestrator's first block (1190 to 1199) sorts before migrations it now builds on, so it takes a second block, 1390 to 1399.

## Amendment (2026-10-21): A83 to A99

A83 (integration runtime, import and warehouse delivery) takes 1400 to 1409, A84 (calendar feeds and the project inbox) 1410 to 1419, A85 (Edge Function bundles and kiosk re-keying) 1420 to 1429, A86 (settings surfaces) 1430 to 1439, A87 (global search) 1440 to 1449, A88 (collaboration and power editing) 1450 to 1459, A89 (marketplace alerts and Gateway gaps) 1460 to 1469, A90 (operator console) 1470 to 1479, A91 (automation engine) 1480 to 1489, A92 (Compass NFC, receipts and external screens) 1490 to 1499, A93 (Compass orgs, brand, widgets and passes) 1500 to 1509, A94 (supply chain and platform operations) 1510 to 1519, A95 (AI entry points) 1520 to 1529, A96 (sandbox, feedback, analytics and installable apps) 1530 to 1539, A97 (locales, canon translations and rates) 1540 to 1549, A98 (sustainability measurements) 1550 to 1559 and A99 (authentication follow-ups) 1560 to 1569.

Within the orchestrator's second block, 1390 adds the project time zone to engagements, 1391 restores the feed post defaults that 1365 dropped, and 1392 to 1399 hold the fixes from the batch-c integration audit: 1392 to 1394 for notifications, 1395 to 1397 for settings and approvals, and 1398 and 1399 for calendars.

## Amendment (2026-10-23): a third orchestrator block

The orchestrator's second block (1390 to 1399) sorts before A83 to A99's ranges, so fixes that join the batch-c integration audit fixes with their work take a third block, 1590 to 1599, which sorts after every agent range in use. 1590 recreates private.notify and app.claim_notification_deliveries from A89's 1461 with 1393's actor and bypass window put back, which 1461 dropped when it redefined both from 1367. It also recreates app.claim_sms_summaries from 1393 so that its suppression, category-drop and claim updates touch only a held text's live queue row, and A90's private.notify_moderation_decision and app.console_decide_appeal from 1473 so that their notifications name the platform as the actor rather than the operator who decided. 1591 restates the private.invariants row for invariant 8 (1220) in the words ADR 0033 decision 56 gives the spec: access codes, recovery codes and kiosk PINs are stored hashed, and second-factor secrets are held encrypted by the auth service. 1592 recreates app.open_support_ticket from 0643 so that its refusal for the Access plan names the help center alone, as the Service Level Agreement does since decision 73 deferred the community forum and in-app chat. 1593 adds the `compliance.us_forms` flag to A18's flag system (0540), off by default, behind which ADR 0033 decision 54 defers A82's OSHA forms and WH-347, with a guard on the tables of 1385 and 1386 that refuses their new rows and every issue of a certified payroll while the flag is off. 1594 restates the description 1060 gave app.partner_client_prices, which said the partner bills its clients through Stripe Connect: under decision 66 the partner invoices them itself and XOS records the price for its reference.

## Amendment (2026-10-23): blocks for the owner decisions of 2026-10-23

The work that follows the owner decisions of 2026-10-23 (ADR 0033) takes blocks after the orchestrator's third: 1600 to 1609 for record keys in record notifications, 1610 to 1619 for the canon rulings and Standard Library seeding (WP18), 1620 to 1629 for the notification and access decisions (quiet-hours bypass, delivered reports in the Inbox, expenses for the Field role, spend authority, engagement fields), 1630 to 1639 for reporting and blocking in Compass and Sign in with Apple, 1640 to 1649 for Checkout, and 1650 to 1659 for operations (the read-only backup login and inbound email). Within WP18's block, 1613 came from the release candidate's CI repair: it restates private.gl_account_for_line so that members, who have no usage on schema private, can read the accounts budget and change order lines post to.

Within those blocks, 1600 adds private.record_key, a record's display key read as app.record_display_key reads it, and recreates the emitters of notifications about a record so that their message arguments carry the key the Inbox opens the record by: private.after_comment_mention and private.notify_comment_subscribers from 0580, private.notify_record_assignment from 1394 and A91's app.send_automation_notice from 1481.

## Amendment (2026-10-24): a fourth orchestrator block

The open-work packages A100 to A150 of the release after 4.0 take 1660 to 1999 in blocks of ten, so the orchestrator's fixes for that release take a fourth block, 2000 to 2009, which sorts after every one of them and after everything 4.0 applies. A migration that ships after a release must sort after every migration the release applied, or `supabase db push` refuses it as out of order. 2000 recreates api_public.open_share_link from 1380, its latest definition, with the opened file version as one more result column, so that a watermarked copy opened from a share link links to /files/{version} instead of printing the bearer link (finding A69-013). 2001 anonymizes the client of the CSMIA26 activation throughout the canon and generalizes the Standard Library SOPs and documents written from it, and 2002 releases those rows to every org (owner decisions on Linear RRR-67, 2026-10-24).

## Amendment (2026-10-25): the open-work ranges move after 4.0

4.0 applied 2000 to 2002 on production, so every open-work range in 1660 to 1999 now sorts before a migration the release applied, and `supabase db push` would refuse it as out of order. Each open-work package's migrations therefore move up by 350 when the package merges: 1660 becomes 2010, 1700 becomes 2050 and 1999 becomes 2349. The packages keep their order and their blocks of ten, and the orchestrator's 2000 to 2009 stays below all of them. A101's 1670 and 1671 shipped in 4.0 and keep their numbers. A104 is the first to move: 1700 and 1701 are now 2050 (account security notices) and 2051 (import finished notices). A100's 1660 and 1661 are now 2010 (vendor bank account encryption) and 2011 (supplier certificate number encryption). A102's 1680 is now 2030 (collection exports). A109's 1730 is now 2080 (Compass Profile certifications and documents), and A114's 1750 is now 2100 (custom object record activity). Fixes to merged packages that review found after merge take blocks from 2350: 2350 lets a supplier diversity certification be declared with its number in one call (A100), 2360 returns an export's rows as one value so PostgREST's 1,000-row cap no longer cuts them, 2370 adds the export views that scope My Work, Activity and receipts as their pages do, and 2380 and 2381 carry a page's default filters, such as archived projects, into its export (A102). A103's 1690 and 1691 are now 2040 (uploaded PDF watermarks) and 2041 (file handover), A121's 1800 and 1801 are now 2150 (bulk edit of logistics and hospitality) and 2151 (bulk edit of guest lists), A122's 1810 and 1811 are now 2160 (Gateway bulk actions) and 2161 (Gateway live updates), and A123's 1820 is now 2170 (live lists and presence); A108 and A112 add no migration. A129's 1870 is now 2220 (dashboard layout settings), A130's 1880 and 1881 are now 2230 (partition trigger identity) and 2231 (time entries partitioned by month), A135's 1930 and 1931 are now 2280 and 2281 (separation of duties options), and A137's 1950 is now 2300 (console platform metrics); A147 adds no migration. A106's 1710 to 1712 are now 2060 (Realtime channel rules), 2061 (field history events) and 2062 (instants in bulk expectations), A113's 1740 is now 2090 (recent projects and favorite order), and A117's 1760 is now 2110 (required custom field values); A150 and A151 add no migration.

## Amendment (2026-10-28): advancing blocks 2600 to 2769

The advancing packages of ADR 0100 (owner decisions on advancing, 2026-10-28; R0, RRR-176) take blocks from 2600, which sorts after every migration applied so far (the newest is 2381) and after the post-merge fix series that grows in tens from 2350. R1 (wiring fixes) takes 2600 to 2609, R2 (read gaps) 2610 to 2619, R3 (offerings) 2620 to 2629, R4 (roster core) 2630 to 2649, R5 (project facts) 2650 to 2659, R6a (profile deprecation) 2660 to 2669, R7a (supply bridge) 2680 to 2689, R7 (allocations) 2690 to 2699, R8 (Gateway assignment) 2700 to 2709, R9 (typed sections) 2710 to 2729, R10 (token parity) 2730 to 2739, R11 (heatmap, reminders and notices) 2740 to 2749, R12 (agency staff on shifts) 2750 to 2759 and R6b (profile contract) 2760 to 2769. R7a merges before R7, so it takes the first ten numbers of the 2680 to 2699 block and R7 the last ten. R6b merges one release after R6a, after higher advancing numbers are applied, so it takes 2760 to 2769 and 2670 to 2679 stays unused. No other block moves.

The notification-kind seed stays the highest-numbered seed. The advancing seeds run R4 2649, R5 2650, R6a 2660, R7 2698 and R11 2749, in dependency order. Any other package that adds notification kinds after 2649 has merged moves its seed above the highest advancing seed applied.

A package that merges after a higher-numbered migration is applied on production renumbers above it, as the 2026-10-25 amendment requires. If batch-c ships with 2381 applied before an open-work package of A103 to A151 merges, that package cannot move up by 350 again, because 2390 to 2699 would overlap advancing: unmerged open-work packages pack into 2390 to 2599 in blocks of five, in their existing order.

Every new view in schema app, private or xpms revokes SELECT from xos_backup, which 1650 grants by default on every new relation there (`1650_backup_reader_login.sql:71`), as `2370_export_scoped_views.sql:53` does. From A108's merge, every package that adds a foreign key, an array column or a counted column runs the A108 lints (supabase/tests/1282\_\*) and registers each hit in docs/adr/denormalization-register.yaml, then runs `pnpm --filter @xos/schemas generate:denormalization` (ADR 0103).

## Amendment (2026-10-28): 2390, Trash registered by the migrations

The post-merge fix series takes its next block, 2390 to 2399. 2390 decides which of the thirteen soft-deletable tables that later migrations made eligible belong in Trash, makes `private.sync_trash_tables` reconcile the registry, names a Confidential Trash title in `private.view_column_sources`, and runs the sync so the state after the migrations is the state after the nightly sweep (ADR 0110, RRR-193). Unmerged open-work packages that pack into 2390 to 2599 start above the highest fix block applied. From 2390, a migration that adds a soft-deletable table or makes one eligible for Trash follows ADR 0110's rule: it lists the table in `private.trash_excluded_tables` when its rows must not be restored, and ends with `select private.sync_trash_tables();`, which pgTAP 2390 checks.

## Amendment (2026-10-31): the migrations of the first merge train

From 2026-10-31 approved packages merge into batch-c in trains: several packages merged together on one integration branch, checked by one local gate and one CI run (owner, 2026-10-30). The first train carries the 4.1 set. A119's 1780 and 1781 are now 2130 (bulk edit of projects, work orders, punch lists and documents) and 2131 (restoring from Trash skips the append-only ledgers), under the 2026-10-25 move of 350. 2605 narrows an Account Member's reads of per diems and lot movements to the engagements they answer for (private.engagement_principal) until R4's assignments land (RRR-209 interim, release plan of 2026-10-28); it takes a number in R1's block, which R1 left unused above 2604. R4 (roster core) adds 2630 to 2638 (account acceptance, engagement assignments, the roster area of engagement access, roster entries and self entries, their RPCs, invitations, views and work detail shares), 2641 (private.party_org_ids reaches a person's live roster entries) and 2642 (roster notifications), with its notification-kind seed at 2649. 2632 widens private.engagement_principal to the Advancing Leads assigned to an engagement, so 2605's reads follow R4's assignment model once both are applied.

Two later merges must combine definitions rather than replace them. A118's 2122 and A119's 2131 both redefine app.restore_trash_item: 2131 sorts after 2122, so A118 merges with a migration above both that keeps 2122's restore of a row's children and 2131's skip of the ledgers. A127's 2200 adds an open-offer union to private.party_org_ids, which R4's 2641 recreates from 1131 alone, so A127 merges with a migration above 2641 that keeps 1131's unions, R4's roster-entry union and A127's Sent or Countered offer union, restating security definer, search_path '', the comment and the revoke. A127's notification-kind seed 2201 also sorts below R4's 2649, so it moves above the highest seed applied when A127 merges, as the 2026-10-28 amendment requires.

## Amendment (2026-11-01): 4.1 applied, so the next train moves up by 1000

4.1 applied 2010 to 2649 on production on 2026-11-01, so a migration numbered below 2649 that ships later would sort before one the release applied, and `supabase db push` would refuse it. The packages of merge trains 2 to 4 (4.2) therefore move up by 1000 when they merge, keeping their order and their blocks of ten: A107's 2070 and 2071 are now 3070 and 3071, A120's 2140 is 3140, A126's 2190 is 3190, A128's 2210 and 2211 are 3210 and 3211, A132's 2250 to 2253 are 3250 to 3253, A133's 2260 is 3260, A134's 2270 to 2272 are 3270 to 3272, A136's 2290 is 3290, A138's 2310 is 3310, A139's 2320 and 2321 are 3320 and 3321, A140's 2330 to 2333 (and its seed 2332) are 3330 to 3333, A146's 2340 is 3340, and the parity packages P1 (2780 to 2782), P4 (2810 and 2811), P6 (2830) and P10 (2870 to 2872) are 3780 to 3782, 3810 and 3811, 3830, and 3870 to 3872. Moving every one by the same amount keeps each dependency in order (P10's 3870 still follows A136's 3290) and places the train above every reserved block. Their pgTAP suites move with them, and every mention of the old numbers in code, comments, database comments, ADRs and findings now names the new ones. Packages that merge after 4.2 is applied move above its highest migration in the same way.

## Amendment (2026-11-01): the advancing packages follow 4.2, up by 2000

The advancing packages R5 to R10 and R12 merge after 4.2, whose migrations run to 3872, and R9 depends on A107 and A140 from it. Their blocks therefore move up by 2000 when they merge, keeping their order: R5's 2650 to 2657 are now 4650 to 4657, R6a's 2660 to 2664 are 4660 to 4664, R7a's 2680 to 2683 are 4680 to 4683, R7's 2690 to 2698 are 4690 to 4698, R8's 2700 to 2702 are 4700 to 4702, R9's 2710 to 2716 are 4710 to 4716, R10's 2730 and 2731 are 4730 and 4731, and R12's 2750 to 2756 are 4750 to 4756. Their pgTAP suites and shared fixtures move with them, and every mention of the old numbers and file names now names the new ones; migrations production already applied are never rewritten, even where a number like 2650 appears in their data. The notification-kind seed stays the highest seed: R7's 4698. R11 (2740 to 2749) and R6b (2760 to 2769) move above the highest migration applied when they merge.

## Amendment (2026-11-01): merge train 6 follows the advancing chain, up by 3000

Merge train 6 (4.4) carries A124, A127, A131, P3, P5, P7 and P9, which merge after the advancing chain of 4.3 (to 4756). Their blocks move up by 3000, keeping the order they were written in: A124's 2180 to 2184 are now 5180 to 5184, A127's 2200 and 2201 are 5200 and 5201, A131's 2240 and 2241 are 5240 and 5241, P3's 2800 to 2802 are 5800 to 5802, P5's 2820 to 2822 and its seed 2829 are 5820 to 5822 and 5829, P7's 2840 and 2841 are 5840 and 5841, and P9's 2860 to 2862 and its seed 2869 are 5860 to 5862 and 5869. P7 builds on A124 and P9 on A127, so each restates its base's definitions from the moved numbers. The notification-kind seed stays the highest seed: P9's 5869, with every kind of 5201 and 5829.

A move puts a package's definitions after migrations it was not written against, so each moved function, view and policy was compared with every other definition of the same object from 2180 up, and these carry the other side's changes: A127's private.party_org_ids keeps R4's roster-entry union (2641); A127's private.notify_shift_change and private.notification_link_actions, and P9's restatement of the latter, keep R12's roster-entry worker (4750), and answering a roster entry's shift from a notification (app.act_on_notification, app.decline_shift) admits the agency staff member placed on it; P5's private.scanned_upload_bucket and object_scan_read_gate keep R9's party-uploads (4712); P3's five-argument private.fuzzy_candidates (5800) leaves archived venues out as A124's 5182 does; P9's app.inbox_items keeps the role lens's step approver columns (A128, 3211) and appends its own after them. A package that merges later checks its moved definitions the same way, against definitions both below and above it.

## Amendment (2026-11-01): merge train 7

Merge train 7 carries B16, B1, B5 and B6, which merge after train 6 (to 5869) and keep its offset of 3000. B6 (change tracking and show day views, RRR-230) moves 2950 to 2953 to 5950 (change tracking), 5951 (communication marks), 5952 (itinerary changes) and 5953 (the Today and Show day layouts), with its pgTAP suites; its references to its bases name their moved numbers (A131's 5240, field history of extension rows, and 5241). B6 adds no notification kind, so the train's seed stays 6059. Nothing B6's migrations define (private.audit_field_changes, private.audit_changes_since, app.changes_since, the seen-mark and communication functions, private.my_itinerary_changes and api_external.itinerary_changes) is defined by another migration from 2180 up, and the views whose predicates 5952 restates for removed rows, api_external.travel and api_external.lodging, are still last defined in 4701, so no definition is carried over. The 2220 dashboard layout suite keeps its number (A129 applied it in 4.1) and now counts the Today and Show day layouts of 5953.

## Amendment (2026-11-06): merge train 8 moves above train 7 and RRR-244

Merge train 8 carries A118, P2, P8, A144 and A145. Production's migrations stop at 5869, and train 7 and RRR-244 take numbers to 6060, so the train's blocks move above them, keeping A118 before P2 before P8: A118's 2120 to 2122 are now 6100 to 6102, P2's 2790 to 2794 and its seed 2790 are 6110 to 6114 and 6110, and P8's 2850 to 2854 are 6120 to 6124 with its notification kind seed 2859 at 6129. 6125 is the train's own: public live links and display screens read a time to be confirmed as TBC, restating api_public.live_view and api_public.live_display from 3781. 6059 stays as history with train 7's kinds; 6129 adds P8's availability.requested and carries them. A144 and A145 add no migrations.

P2's change to the applied seed 0203 is not carried: 6113 widens the wording of show.cue.call on the database, and capabilities.yaml keeps 0203's wording so the seed still matches its generator.

Each moved definition was compared with every other definition of the same object from 2000 up, in both directions, and these carry the other side's changes: P2's api_external.records and api_public.calendar_feed leave out A124's archived records (5183, 5184), and its api_external.engagement_up_next keeps R8's roster entry engagements (4701). P8's app.calculate_payroll_run keeps RRR-244's period bounds on the project's local days (6060, private.project_day_start). A118's app.restore_trash_item keeps 2131's walk of only the tables whose deleted_at the caller may update, which applied 2131 already does, so the two definitions agree and the 2026-10-31 amendment's combine is done. Nothing P8 adds compares dates on UTC days: its minute shifts, backlog placement and polls read the project's time zone.

## Amendment (2026-11-06, merge train 9)

Merge train 9 carries B4, B7, R11, P9b, B3, B8, B14 and B15. Production's migrations stop at 6059, train 8 goes to 6129, and the legal fixes on other branches use 6070 to 6079 and 6140 to 6174, so this train takes 6200 to 6499, in the order its packages merge: B4 6200 to 6206, B7 6210 to 6215, R11 6220 to 6225, P9b 6230, B3 6240 to 6245, B8 6250 to 6257, B14 6260 to 6268 and B15 6270 to 6275. Their pgTAP suites and seeds move with them. The notification kind seeds of R11, B8, B14 and B15 are one seed at the top of the block, 6499, so the highest seed carries every kind; 6129 stays as history and its drift test moves to 6499.

A moved migration runs after work it was not written against, so each function, view and policy it defines was compared with what now sits below and above it. Carried forward: 6212 keeps 5184's archived filter in `api_public.calendar_feed`; 6224 and 6264 keep P9's approvals and R12's roster workers in `app.act_on_notification` and `private.notification_link_actions`, and 6264 adds its record reviews beside R11's roster answers; 6230 keeps B7's wrap-up pair in `app.my_capabilities_on_project`; and 6250 keeps P9's approval hold in `private.decide_access_scan`, as refusal reason Not Approved. Dropped as already applied below: `private.party_org_ids` in 6222, 6230 and 6267, `api_external.engagement_up_next` in 6267 (5200 and 6110 hold them), and B8's 2978 bucket union (5821 holds it). B7's day sheet template is version 3, because B5's contacts already shipped as version 2.

## Amendment (2026-11-06, merge train 10)

Merge train 10 carries B2, B9, B10, B11, B12 and B13, the last launch packages. Production's migrations stop at 6059, train 8 goes to 6129, the legal fixes on other branches use 6070 to 6079 and 6140 to 6174, and train 9 holds 6200 to 6499, so this train takes 6500 to 6799, in the order its packages merge: B2 6500 to 6507, B9 6510 to 6517, B10 6520 to 6526, B11 6530 to 6538 with its seed 6530, B12 6540 to 6548 and B13 6550 to 6558. Their pgTAP suites and seeds move with them. The notification kind seeds of B2, B9, B10, B11 and B13 are one seed at the top of the block, 6799, so the highest seed carries every kind; 6499 stays as history and its drift test moves to 6799. B9's 2988 repaired only that branch's stacked base and is dropped: 5200 already holds both clauses.

A moved migration runs after work it was not written against, so each function, view and policy it defines was compared with what now sits below and above it. Carried forward: 6501 keeps 6125's rule in the live link payloads, so a time to be confirmed sends start_tbc and a cue to be confirmed sends no planned_at; 6511 keeps R12's roster workers, P9's approvals, R11's roster answers and B14's record reviews in `app.decline_shift`, `private.notification_link_actions`, `app.my_notifications_awaiting_answer` and `app.act_on_notification`, and adds "Still coming?" beside them; 6524 keeps the capabilities B7 and B14 added to `app.my_capabilities_on_project`; 6525 keeps 5200's open-offer clause in `private.party_org_ids` and R10's invitations in `app.my_pending_invitations` and `app.respond_party_invitation`; 6526 keeps 5800's `private.fuzzy_candidates`; 6547 keeps B11's need checks in `private.guard_po_line`; 6537 keeps B10's pool invitations, and 6558 keeps B10's and B11's destinations, in the import functions, so an import names a running order, a project, a purchase order or a budget; and 6556 starts `app.budget_line_amounts` from 6541, so a credit counts against Actual beside approved crew time. Dropped as already applied below: `private.party_org_ids` and `private.notify_shift_change` in B9's 2988.

## Amendment (2026-11-08, merge train 11)

Merge train 11 carries the legal and safety work, the last launch release: RRR-247's safety flags, RRR-248's billing cancellation, rating privacy, offered territories, Compass acceptance and the minimum age of 18, sensitive data consent, the legal queue and one-person appeals, the security controls, deletion names, the public homepage and the Compass content filter, and RRR-246's public legal documents. Production's migrations stop at 6129 and release 4.7 (trains 9 and 10) applies 6200 to 6799 first, so these branches' numbers, 6070 to 6079 and 6140 to 6199, would sort below 4.7's and apply out of order. They move to 6800 to 6999, keeping the order their dependencies need: safety 6070 and 6071 are 6800 and 6801; billing 6140 to 6143 are 6810 to 6813; ratings 6145 and 6146 are 6820 and 6821; territory 6150 is 6830; Compass acceptance 6155 is 6840, with its seed; sensitive consent 6160 to 6163 are 6850 to 6853; the legal queue 6165 to 6168 are 6860 to 6863; the legal documents' partner grant 6180 is 6870, with its seed; deletion names 6190 is 6880; and the content filter's 6195 to 6197 are 6890 to 6892. Their pgTAP suites move with them. The branches' notification kind seeds (6079, 6144, 6149, 6164 and 6169) are one seed at the top of the block, 6999, which carries every kind; 6799 stays as history and its drift test moves to 6999. Billing comes before ratings and ratings before Compass acceptance, because 6840 deletes the rating opt-in 6820 creates, and deletion names come after all three, because 6880 restates the deletion lists each of them restates.

A moved migration runs after work it was not written against, so each function, view and policy it defines was compared with every other definition of the same object, below and above it. Carried forward: `private.account_deletion_kept` keeps every item of 6813 (the renewal consent) and 6820 (the rating opt-in and disputes) in 6820 and 6880, with 6880's worked engagements; `private.account_deletion_tables` in 6820 and 6880 keeps B10's registration, access link, pool invitation and rate tables (6525), and 6880 keeps the rating opt-in; `private.erase_age_refused_records` (6840) also deletes the rating opt-in; 6892's `app.send_chat_message` keeps 6242's rule that a show channel never tells a Client what was said. Added for the clashes: 6822 makes B9's `app.crew_ratings` (6517) apply the rating rule of 6820, and 6854 makes R11's `app.roster_readiness` (6220) read dietary, accessibility and allergy states only while the person's own consent stands (`private.sensitive_consent_stands`, 6850). B10's registration pages already hold the floor of 18 (6521, 6522). 6893 (RRR-248) restates `app.subscription_pause_status` (6051) through `private.pause_months`, so a pause that starts on the 29th to the 31st shows the months chosen.

## Amendment (2026-11-09): migration numbers name their release

Every train from 4.1 to 4.8 had to move its blocks above what production had applied, by 1000, 2000 or 3000, and then compare every moved definition with what now sat around it. From the first migration after 4.8, a migration's number names the release that first ships it, so it is right when it is written and never needs to move.

1. **The 4.0 era is closed.** Releases 4.0 to 4.8 applied four-digit numbers up to 6999, which never change. No new migration takes a four-digit number.
2. **Release numbers.** A new migration is numbered `9MMmmBBSS`, nine digits:
   - `9` marks the release era. Supabase sorts versions as text, so it puts every release number after 6999; the fixed width keeps text order and number order the same.
   - `MM` and `mm` are the major and minor version of the release that first ships it: `0409` for 4.9, `0500` for 5.0.
   - `BB` is its block in that release: `00` for fixes made on the release train itself, `01` to `98` for the release's packages in dependency order, and `99` for the release's integration and its patch releases.
   - `SS` is its place in the block, `01` to `99`.

   So `905001203` is 5.0, package 12, the third migration, and `904090001` is the first 4.9 fix. Its pgTAP suite takes the same number, as before.

3. **5.0.** All the post-launch packages ship together as 5.0 (owner decision of 2026-11-09). Package PLn takes block `n`: PL1 writes `905000101` to `905000199`, PL68 `905006801` to `905006899`. Every package depends only on packages with lower numbers, so block order is dependency order. A package that seeds notification kinds does so at the top of its own block (`9050nn99`); at integration, one seed in block 99 (`905009901`) carries every kind, as 6999 does for 4.8, and the clash fixes integration needs follow it (`905009902` up).
4. **4.9 and later 4.x releases.** A launch fix after 4.8 is a 4.x release: the next is 4.9, numbered `90409BBSS` with block 00 for its fixes. Every 4.x release number sorts below 5.0's.
5. **After a release ships**, its numbers below its highest applied one are closed: `supabase db push` refuses a migration that sorts before the last one applied. A patch release (5.0.1) continues in block 99 after the release's highest number; anything larger waits for the next minor release.
6. **A package that misses its release** moves to the release that ships it, keeping its block and places: a 5.0 package that ships in 5.1 moves from `9050nnSS` to `9051nnSS`. This is the one case a release number changes, and it only happens to migrations no environment has applied.

`infra/db/src/migration-numbers.ts` reads and writes the numbers, and `infra/db/test/migration-numbers.test.ts` holds every migration in the repository to them: a four-digit number above 6999, a release before 4.9, place 00, a duplicate number, or a name whose text order differs from its apply order fails the check. The Supabase CLI was checked against a local stack at 6999: it applied `904090001` and then `905000101` in that order, `max(version)` read `905000101`, and it refused a `904090002` added after `905000101` was applied.

## Amendment (2026-12-04, accepted): the 905 band ships in 6.0, block 00 is the foundation, the 906 band, and released migrations are hash-checked

Status of this amendment: Accepted by the owner on 2026-12-04. Drafted by work package G4 of the release 6.0 plan ([`docs/plans/release-6.0-ghost-ship.md`](../plans/release-6.0-ghost-ship.md), sections 6.1 and 8.1, work package G8, decision D2); it takes effect when the owner approves it. It follows [ADR 0170](0170-industry-neutral-core-and-industry-packs.md) and [ADR 0181](0181-release-6-0-folds-in-5-0.md) (no 5.0 tag). The amendment of 2026-11-09 stands except where this one changes it.

1. **The 905 band ships in 6.0.** There is no 5.0 release. The post-launch packages keep their `9050nnSS` numbers and ship in 6.0 under them. Item 6 of the amendment of 2026-11-09 (a package that misses its release moves to `9051nnSS`) does not apply to the move from 5.0 to 6.0: the 905 numbers already sort before every 906 number, and renumbering about 213 files across 40 branches gains nothing.
2. **905 block 00 is the 6.0 foundation.** `905000001` to `905000099` hold the foundation of ADRs 0171 to 0177 (work packages G11 to G18), which sorts before PL1 (`905000101`). No PL package uses block 00 (measured: 0 of 213 added files). After the fixture industry pack proof (G56), block 00 is frozen: no file in it is edited again, and a later foundation change is a new forward migration after the last used place.
3. **The 906 band.** `90600BBSS` holds the conversions of 4.x objects to the core and industry pack model, after every PL block. Blocks: 00 release-train fixes; 01 enum to lookup; 02 project spine; 03 canon readers and phase sets; 04 record kinds; 05 places, engagements and mixed splits; 06 modules, permissions and plans, and the industry pack column on domain event types; 07 industry-pack-gated access; 09 unused in 6.0; 10 to 19 events-pack registration and seeds; 20 to 29 the switches of PL code onto the conversions and integration fixes; 30 to 39 the 906 migrations of held packages (30 PL34, 31 PL51); 99 the integration seed (`906009901`). A 905 migration never references an object first created in 906.
4. **Release 6.1** is `90601BBSS`. It carries the contract step: the old enum types, the event columns and their sync triggers are dropped there, not in 6.0.
5. **The header.** Every migration numbered above 904190999 starts with `-- industry-pack: core` or `-- industry-pack: events` (ADR 0173).
6. **Released migrations are immutable and hash-checked.** Every migration of v4.20.0 is hashed into `infra/db/released-migrations.sha256`. Each later 4.x release appends its own migrations as a release-checklist step, and from then on they are released. `infra/db/test/migration-numbers.test.ts` fails when any listed file changes; this check blocks from the next 4.x train. A released object is changed only by a new migration. The PL16 edit to `0150_xpms_canon_seed.sql` is repaired this way.

`infra/db/test/migration-numbers.test.ts` gains the cases: `905000001` and `906000101` parse; ten-digit names such as `9050000001` throw `/9MMmmBBSS/`; 905 block 00 is reserved for the foundation; a migration above 904190999 without the header is reported until G11 lands and fails after it.
