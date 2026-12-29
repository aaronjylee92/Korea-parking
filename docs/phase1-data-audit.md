# Phase 1 data audit: Gwangju parking app

Audited 2026-12-28 for Gwangju Metropolitan City (광주광역시, now part of
전남광주통합특별시), not Gwangju-si in Gyeonggi.

**Target:** a free Home Screen web app for iPhone that never expires.

## Verdict: conditional go

- **Supported now:** which spots get enforced, at what times, and a list of 806
  parking lots including 167 official street-parking entries (노상).
- **Works, with gaps:** the on-the-spot location check. Zone outlines load and
  follow real streets, but coverage is thin in Seo-gu and Dong-gu (finding 5).
- **Never supported:** "you may park here" based on missing data.

## Sources checked

Dataset IDs are from data.go.kr. "Read" means the file was downloaded and counted.

| ID | Dataset | Status | Records | Data covers | Licence |
|---|---|---|---|---|---|
| 15107987 | Public and private lots | Read | 806 | Page modified 2026-03-31 | Unrestricted |
| 15065552 | Nam-gu enforcement | Read | 43,459 | 2026-01-01 to 2026-11-18 | Unrestricted |
| 15039753 | Gwangsan-gu enforcement | Read | 215,945 | 2024 | Unrestricted |
| 15086023 | Buk-gu enforcement | Read | 179,771 | 2022-01 to 2023-10 | Unrestricted |
| 15142136 | Dong-gu enforcement | Read | 56,176 | 2024 | Attribution |
| 15091077 | Seo-gu alert locations | Read | 140 | 2025-10 to 2026-01 | Unrestricted |
| 15098622 | C-ITS zones, school zones, live spaces | Read 2026-12-29 | 258 zones, 418 school zones, 9 lots | School zones 2021, zones undated, spaces live | Unrestricted |
| 15099883 | Korea Transportation Safety Authority lots | Spec only, needs key | Unknown | Page modified 2026-10-01 | Unrestricted |
| 15012896 | National lot standard data | Not read, download failed | Unknown | Updated twice a year | Not checked |
| 3043284 | Public lot list | Rejected | - | 2025-05 | No commercial use or changes |

C-ITS operations: `getParkingZone`, `getSchoolZone`, `getFreeParkingSpace` under
`https://apis.data.go.kr/6290000/gjcitsdata`.

OpenStreetMap coverage was not measured: every Overpass request failed.

## Findings

### 1. None of the downloaded files has coordinates

They contain addresses or place names only. Of 25 lot addresses sent to
OpenStreetMap's Nominatim geocoder, 11 matched, 10 found nothing and 4 errored.
No match was building-level: they were roads or whole neighbourhoods. Using them
would put pins in the wrong place, so Nominatim is ruled out.

Next options: coordinates from the two keyed APIs, then a Korean address geocoder.

### 2. Street parking by district

Only 421 of 806 entries name a managing office. All 167 street entries do.

| District | Street parking entries |
|---|---|
| Nam-gu | 75 |
| Dong-gu | 37 |
| Seo-gu | 36 |
| Gwangsan-gu | 15 |
| Buk-gu | 4 |

Many street entries are address ranges (e.g. `군분로78~대남대로329`), so each needs a
line on the map, not a pin. The file has no fees or hours.

### 3. Enforcement is concentrated

The 50 most-fined place names account for this share of all fines:

| Dong-gu | Nam-gu | Gwangsan-gu | Buk-gu |
|---|---|---|---|
| 64% | 51% | 51% | 41% |

Fixed-camera place names: Gwangsan-gu 160, Buk-gu 143, Nam-gu 77. Gwangsan-gu's
matches the 160 fixed cameras the district reported in January 2025. Dong-gu's
file does not say how each violation was caught.

### 4. "Cameras off" does not mean safe

Citizen reports produced 26% (Gwangsan-gu), 33% (Nam-gu) and 34% (Buk-gu) of
records. In Nam-gu and Buk-gu about a fifth of those were timed between 8pm and
7am, when fixed cameras recorded almost nothing.

Fixed cameras also work weekends: 15% to 33% of their records by district.

### 5. Zone outlines are usable but uneven

![Zone coverage by district](zone-coverage.png)

| District | Enforcement zones | School zones |
|---|---|---|
| Buk-gu | 98 | 118 |
| Gwangsan-gu | 81 | 136 |
| Nam-gu | 41 | 55 |
| Dong-gu | 24 | 34 |
| Seo-gu | 14 | 75 |

- All 676 outlines are valid shapes. Districts were assigned by each outline's centre.
- Seo-gu's alert file lists 140 enforcement places against 14 zones. Five Seo-gu
  landmarks were 205 to 855 m from the nearest zone. Four of the five Nam-gu
  landmarks tested could be located, and all were within 78 m of one.
- This was a spot check: 9 of 23 landmarks could not be located, and none of the
  Gwangsan-gu ones could.
- One Seo-gu outline (상무지구전체) covers 0.8 km2, a whole neighbourhood. It must
  read as "enforcement area", not as a precise zone.
- Enforcement zones carry no date and no hours. School zones date from 2021;
  asking for the previous day's returned nothing.

### 6. Live spaces cover 9 lots

One lot is listed twice. Two showed 0 free and two showed completely empty, which
may be stuck sensors, and one was timestamped in the future. Show these with
their update time, or leave them out.

## District rules

"Observed" is what the records show, not an official rule.

| District | Fixed-camera hours | Grace period | Lunch exemption | Source |
|---|---|---|---|---|
| Seo-gu | Weekdays 08:00-20:00, from 2026-08-01. Weekends unknown | 15 min; 1 min in strict zones | Unknown | [Newspim, 2026-07-22](https://www.newspim.com/news/view/20260722000298) |
| Nam-gu | Weekdays 07:00-19:00; records also show weekends | Unknown | Observed: no fixed-camera records 11:00-14:00 | [Namdo Ilbo, 2026-01-25](https://v.daum.net/v/20260125185144894) |
| Gwangsan-gu | 85 of 160 cameras 08:00-20:00, others were 07:00-21:00 | Unknown | Unknown, file has no times | [Asia Business Daily, 2025-01-07](https://www.asiae.co.kr/en/article/2025010714170780566) |
| Dong-gu | Unknown | Unknown | Observed: 6% of records 11:00-14:00, then 32% in the hour from 14:00 | Records only |
| Buk-gu | Observed: mostly 08:00-20:00 | Unknown | Observed: reduced 11:00-14:00, not zero | Records only, 2022-2023 |

These sources are press reports, not district notices. Confirm each with the
district office before the app shows it as a rule.

Strict zones, 1 minute (Seo-gu's list): within 5 m of hydrants and corners, within
10 m of bus stops, crosswalks, sidewalks, elementary school zones.

## Consequences for the app

1. Keep the three statuses. Enforcement history can add a warning ("often fined
   here") but can never turn a spot into "official parking".
2. Never show "safe now" outside camera hours or at lunch.
3. If enforcement records become a map layer, hold out part of the Dong-gu file
   for the external check. Testing against data the app was built from proves nothing.

## What unblocks Phase 2

- [x] C-ITS zones load and follow real streets
- [ ] Coverage and freshness: **not met** in Seo-gu and Dong-gu. Proceed only if
  the app says so on screen
- [ ] At least one source gives usable lot coordinates
- [ ] Dong-gu holdout check: 90% known zone or "no data", none shown as parking

## Handling the API key

The C-ITS API takes the key in the URL. A header key was rejected as missing.
It is stored as a GitHub Actions secret. `.github/workflows/fetch-data.yml` fetches
the data and commits only the results, weekly once merged to `main`.
The key then never reaches the page or the repo. The
cost is that "live" spaces are only as fresh as the last scheduled run.
