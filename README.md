# Korea-parking

A free Home Screen web app for iPhone that warns when you are in a known
no-parking zone in Gwangju Metropolitan City and lists nearby parking lots with fees and hours.

It never says parking is allowed because data is missing. The curb and signs win.

- `app/`: the site. Static files, no build step. Serve with `python3 -m http.server -d app`.
- `scripts/build_extras.py`: bus stops, hydrants, camera hours and ticket rankings, from files downloaded by hand.
- `app/store.js`: your notes and parked spot, saved only on the phone.
- `app/logic.js`: decides the status. Tests: `npm test`.
- `scripts/`: fetch zones from data.go.kr and convert them for the app.
- `docs/phase1-data-audit.md`: what the data can and cannot support.
- `docs/field-checklist.md`: 30 spots to compare with real streets.

Map and district boundaries © OpenStreetMap contributors (ODbL). Zones: Gwangju C-ITS.

## OpenStreetMap parking

`app/data/osm.json` holds parking areas from [OpenStreetMap](https://www.openstreetmap.org/copyright), © OpenStreetMap contributors, under the Open Database License (ODbL). The app lists them but never uses them to say "Official parking here".

`app/data/names.json` holds place names and street addresses from the same source, for the destination search. The search runs on the phone.
