# Ticket backtest, 29 Dec 2026

The app's check was run on every past ticket whose address exactly matches a known map position.

| District | Tickets | Placed | Addresses |
|---|---|---|---|
| Dong-gu | 56,176 | 175 | 28 |
| Nam-gu | 43,459 | 2 | 1 |
| Buk-gu | 179,771 | 349 | 26 |
| Gwangsan-gu | 215,945 | 4,630 | 390 |

About 1% of tickets could be placed, and most of those are in Gwangsan-gu. Every match is an address that
also has a hydrant or a listed lot, so this can expose errors but can't show how accurate the app is overall.

| Matched by | App's answer | Addresses | Tickets |
|---|---|---|---|
| Hydrant, with hydrants switched off | Known no-parking zone | 124 | 1,826 |
| | No data | 255 | 2,714 |
| | Official parking here | 0 | 0 |
| Lot | Known no-parking zone | 7 | 76 |
| | No data | 24 | 176 |
| | **Official parking here** | **35** | **364** |

Hydrants were switched off for the first group because matching by hydrant address would make the app right by design.

**The 35 lots:** the records give the lot's address, not whether the car was inside it. The Gwangsan-gu records
that give a reason mostly say sidewalk or crosswalk. The answer stays, because the lot itself is official parking, but
lots with 5 or more tickets at their address now carry a warning.

**No data:** at random points 30 to 150 m from listed lots, the app says "No data" 79% of the time in Buk-gu and
88 to 90% in the other districts. Closing that gap needs the districts' own zone lists: see `information-request.md`.

**Still to do:** compare with the real curb, using `field-checklist.md`, and run `five-second-test.md`.
