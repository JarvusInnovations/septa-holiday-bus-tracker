# SEPTA Holiday Bus Tracker

Track SEPTA's decorated holiday buses in real-time across Philadelphia. See where they are now and where they're heading next.

![Screenshot](./screenshot.png)

## Repository Structure

```
├── backend/          # Fastify API server
│   ├── bin/          # Scripts (GTFS download, game standings)
│   ├── config/       # The decorated fleet (fleet.json)
│   ├── data/gtfs/    # Downloaded GTFS schedule data
│   ├── lib/          # Feed polling, schedule loading and route prediction
│   └── test/         # Unit tests
├── frontend/         # React + Vite web app with MapLibre GL
└── .tool-versions    # asdf version management
```

## Prerequisites

- [asdf](https://asdf-vm.com/) with nodejs plugin

## Quickstart

```bash
# Install Node.js via asdf
asdf install

# Download GTFS schedule data
cd backend
npm install
node bin/download-gtfs.js

# Start backend (in one terminal)
npm run dev

# Start frontend (in another terminal)
cd frontend
npm install
npm run dev
```

Open <http://localhost:5173> to view the map.

## Test Mode

To view test buses instead of holiday buses (useful for development when holiday buses aren't running), add `?test=true` to the URL:

<http://localhost:5173/?test=true>

## The Fleet

The decorated vehicles are listed in one place, `backend/config/fleet.json`. The backend tracks them and serves the same list to the frontend for the sidebar.

```json
{
  "notice": null,
  "vehicles": [
    { "id": "9027", "district": "Elmwood" },
    { "id": "3019", "type": "bus", "district": "Callowhill", "name": "Santa Paws", "color": "#1e88e5", "ridesFrom": "2026-12-21" }
  ]
}
```

- `id` is the SEPTA vehicle number and is the only required field.
- `type` is `bus` or `trolley`. If left out, numbers in the 9000s are treated as trolleys.
- `name` is the decoration theme. Leave it out until it's announced.
- `color` is the marker color. If left out, one is assigned.
- `tag` is the theme's name tag, shown beside the vehicle in the theme's own colors: `{ "text": "Star Wars", "bg": "#000000", "fg": "#ffe81f", "border": "#ffe81f" }`. Colors are `#rrggbb`; `border` defaults to `fg`, and an optional `stripes` color draws candy-cane stripes. Leave it out for no tag. Test mode borrows the fleet's tags and colors so they can be previewed.
- `promo` is a friendly plug for a good cause: `{ "text": "Rawr! ...", "linkText": "Learn more", "url": "https://example.org/" }`. When a rider opens the vehicle's card, from the map or the vehicle list, a little dinosaur pops up at the bottom of the card and says `text`, with a link (`linkText`, plus the link's web address) that opens in a new tab. Up to 160 characters of text and 40 of link text; the link must be `https`. Tapping the dinosaur's × hides it for the rest of the browser session. Leave it out for no plug. Test mode borrows it along with the tags.
- `ridesFrom` is the first day the vehicle carries riders (`YYYY-MM-DD`, Philadelphia time), for a vehicle that is decorated before it enters service, such as a bus on display first. Until that day the vehicle is still tracked, the sidebar says "From Dec 21" instead of "Parked" or "Not out", its popup says when it starts carrying riders, and the welcome card says which vehicles are carrying riders now. From that day it is shown like the rest, with no edit or release needed. Leave it out for vehicles already in service.

The sidebar lists vehicles in the order they appear in the file.

Set the `FLEET_FILE` environment variable to load the fleet from somewhere else, such as a mounted ConfigMap. Edits to the file are picked up within a few seconds, with no restart. If an edit is invalid, the last good fleet stays in effect and the error is logged.

### Coming soon mode

While `vehicles` is empty, the site shows a festive "coming soon" notice over the map instead of tracking anything. Add vehicles to go live; empty the list to go back.

Once the fleet is live, first-time visitors get a welcome card over the map instead. Closing it is remembered in the browser, so it shows once per browser.

### About video

To offer a video, set `video` to a Vimeo link. It shows on the coming soon notice, on the welcome card, and in the sidebar. Visitors see a preview and the player opens when they tap it.

```json
"video": { "url": "https://vimeo.com/1144887498", "title": "See last year's Festibuses" }
```

### Event notice

To show a banner on the map (for example on a night when the whole fleet is on display), set `notice`. The dates are optional; without them the notice shows until you remove it.

```json
"notice": {
  "text": "Tonight: see all the Festibuses at LOVE Park, 5 to 8 PM",
  "startsAt": "2026-12-05T12:00:00-05:00",
  "endsAt": "2026-12-05T21:00:00-05:00"
}
```

### Display positions

A vehicle parked on display (such as a bus at LOVE Park) can be given the exact spot it stands, so the map and the game place it there:

```json
{
  "id": "3230",
  "ridesFrom": "2026-12-21",
  "display": {
    "lat": 39.9542,
    "lon": -75.1656,
    "from": "2026-12-12",
    "until": "2026-12-13",
    "hours": [
      { "date": "2026-12-12", "from": "11:00", "until": "19:00" },
      { "date": "2026-12-13", "from": "11:00", "until": "15:00", "lat": 39.9539, "lon": -75.1651 }
    ]
  }
}
```

- `lat` and `lon` are required. `from` and `until` are Philadelphia dates and include both days; leave either out for no limit that way.
- `hours` is optional: a list of windows, each a Philadelphia `date` with wall-clock `from` and `until` (`HH:MM`, 24-hour). A window starts at `from` and ends just before `until`. With `hours`, the display applies only inside a window (and inside `from`/`until` too, when those are given). Without it, the display applies all day on its dates.
- A window's own `lat` and `lon` are optional and replace the block's position for that window only. Use them when the buses park in a different order on a later day: add the new spots to that day's window and leave the earlier days alone.
- `radius` is optional: meters, 300 by default.
- A bad date, a bad time, or an `until` that is not after `from` fails the fleet load with a message naming the vehicle and the window.

A vehicle snaps to its display position only when both hold: the display applies at that moment (inside its dates, and inside a window if it has hours), and the vehicle is either not reporting a current position or reporting one within `radius` of the display position. While snapped it is shown there as parked. A vehicle reporting from farther away (driving in, driving home, moved elsewhere) is shown where it really is. Outside the dates or the hours nothing snaps, however close it is: the vehicle is shown where its feed says, or as not reporting, just like a vehicle with no display position. Festibus Spotter's catch check uses the same rule at the time a photo was taken. Adding or changing a display position is a fleet.json change only.

## Festibus Spotter (the photo game)

Riders catch a Festibus by taking a photo of it up close; the tracker works out which vehicle it was from where and when the photo was taken. The design is in [docs/specs/catch-em-all.md](docs/specs/catch-em-all.md).

The game is set by a `game` block in `fleet.json`:

```json
"game": {
  "startsAt": "2026-12-12T00:00:00-05:00",
  "endsAt": "2026-12-31T23:59:59-05:00",
  "uploadsEndAt": "2027-01-03T23:59:59-05:00",
  "catchRadiusMeters": 150,
  "winnerReplyDays": 3,
  "displayStampLabel": "Met at LOVE Park"
}
```

- **No `game` block:** the game is off and the tracker behaves as it always has. No storage is touched.
- The game takes catches between `startsAt` and `uploadsEndAt`. `endsAt` is the last moment a photo can be taken and count; photos taken in time, and email addresses, can be added until `uploadsEndAt`. With `startsAt: null` it takes none, but position history is still recorded.
- Every number the catch check uses is a setting with a default, in `backend/lib/game-config.js` (radius, accuracy limit, the window around a photo's time, how long a parked vehicle stays catchable after it goes quiet, photo size, rate limits).
- A photo matched to a vehicle before its `ridesFrom` date is a display stamp, marked with `displayStampLabel`. It does not count toward the prizes.

### Public, or preview only

Whether riders see the game is a separate switch, the `GAME_PUBLIC` environment variable:

- **`GAME_PUBLIC` unset or `false`:** the page shows no trace of the game, unless it was opened with **`?spotter=preview`** (for example `https://festibuses.septa.mobi/?spotter=preview`). That visit then gets the whole game, against the real data, with a small "Preview" tag on the game's screens, and the browser remembers it until the tab is closed.
- **`GAME_PUBLIC=true` (or `1`):** everyone sees the game, and the parameter does nothing.

The preview is a switch on what the page shows, not a lock: the API answers the same either way, and catches made in a preview are real.

### Test mode

To try the game away from the buses, open it with one vehicle placed where you are:

```
https://festibuses.septa.mobi/?spotter=test&bus=3230&at=39.9526,-75.1652
```

In that browser only (until you tap "Leave test mode" or close the tab), Star Wars 3230 stands at those coordinates on the map and in your catch check. Catches made this way are test catches: they show with a TEST mark and never count toward the prizes, and a real catch of the same vehicle later replaces one. Nobody else's map or catches change. Set `GAME_TEST_MODE=false` on the server to turn it off without a release.

### Where the game's data lives

Everything the game keeps (players, catches, photos, choices waiting on the rider, position history and the standings) is objects in one private Google Cloud Storage bucket; the pod itself keeps nothing. The object names are listed in the spec.

- **`GAME_BUCKET`** names the bucket. Credentials come from Application Default Credentials: set `GOOGLE_APPLICATION_CREDENTIALS` to a mounted service account key that can read and write it.
- **`GAME_DATA_DIR`** instead keeps the same objects as files in a local directory, for development and tests:

  ```bash
  cd backend
  GAME_DATA_DIR=./data/game npm run dev
  ```

- With a `game` block and neither set, the server stops at startup and says so.

Position history is held in memory and written to the bucket about once a minute and on shutdown, so a crash can lose up to a minute of it. It is read back on startup, so last-seen positions are no longer forgotten on restart while the game is configured.

The tracker team deletes all game data, photos and email addresses included, by March 2, 2027 (60 days after the season ends). Nothing deletes it on its own: this purge is a manual step (see the season-end checklist below), unless a bucket rule is added later to do it.

The API is under `/api/game` (see the spec). The rules and privacy page is at `/#rules`.

### Launch checklist

1. The bucket exists (`jarvus-festibus-game`, us-east4), and a service account key that can read and write it is in the cluster as the sealed secret `festibus-game-gcs` (key `key.json`).
2. `GAME_BUCKET` is set in `kubernetes/deployment.yaml` (it is, to `jarvus-festibus-game`), and the deployment is applied, so the pod has the bucket, the key and `GAME_PUBLIC: "false"`. **Apply this before releasing:** an image with the game block will not start without `GAME_BUCKET` or `GAME_DATA_DIR`.
3. `startsAt` is set in `fleet.json` (it is: December 12, 2026).
4. Release, and deploy the release.
5. Test against production with `?spotter=preview`.
6. Set `GAME_PUBLIC` to `"true"` in the deployment and restart: the game is live for everyone.

### Season-end checklist

1. After entries close (January 3, 11:59 pm), run the standings command below, review the winners' photos and email the winners by hand.
2. Send SEPTA the winners' names and email addresses once they have replied.
3. **By March 2, 2027, delete all game data from the bucket**, photos and email addresses included: every object in `jarvus-festibus-game`. This is a manual step; nothing deletes it otherwise.

### Standings

After entries close, a person runs the standings command with the same `GAME_BUCKET` and credentials as the server (on the cluster, in the pod):

```bash
cd backend
node bin/standings.js                                     # fix the order once, or print it if already fixed
node bin/standings.js --remove-catch <player key>/<id>    # remove a catch whose photo doesn't show the vehicle, then work it out again
```

It lists the bucket's players and catches, ranks riders with an email address by road catches, draws at random within ties, writes the order once to `standings/order.json`, and prints it with the winners' email addresses and photo objects to review. `--remove-catch` takes a catch as printed (for example `3f9a…e1/9902-road`), deletes it and its photos, notes the removal in the order, and works the order out again with the same draws. It sends no email: the winners are emailed by hand.

### Crew page

`/crew` is a page for the crews standing with the buses, shared by direct link only (nothing links to it, and it is marked `noindex`). It shows a large QR code for `https://festibuses.septa.mobi/` (tap for full screen), a cheat sheet of the game's rules to read out, and a tally of catches per vehicle from `GET /api/crew/tally`, refreshed about once a minute. The tally is counts only, cached on the server for 30 seconds. The QR code is drawn at build time (`frontend/src/crew/siteQr.js`, used by `vite.config.js`). The cheat sheet's dates and rules are written into `frontend/crew.html`: if the rules change, change them there too.

## What the Map Shows

Each vehicle in the fleet is in one of four states:

| State | Meaning | On the map |
| --- | --- | --- |
| In service | On a trip and reporting its position | Marker, route line and stops for the next 30 minutes |
| Parked | Reporting its position but not on a trip: at a depot, on display, or between runs | Marker only, slightly faded |
| Last seen | Stopped reporting, or its position is more than 5 minutes old | Faded marker where it last reported, for up to 18 hours |
| Not out | Hasn't reported since the server started | Listed in the sidebar only |

As a vehicle nears the end of a trip, the start of the next trip it's scheduled to run is drawn as a dashed line.

The last-seen positions are held in memory. Without the game they're forgotten when the server restarts; with a `game` block they're read back from the game's position history.

## Schedule Data

A copy of SEPTA's schedule is baked into the Docker image when it's built. The server checks for a newer schedule a minute after starting and every six hours after that, and loads it without a restart.

`GET /health` reports how old the live vehicle data is and which schedule is loaded. It returns 200 whenever the server is up, because restarting can't fix a SEPTA outage.

## Tests

```bash
cd backend && npm test          # unit tests (time, fleet, routing, vehicle status, the game)
cd frontend && npm run lint
```

Both run in CI before the image is built.
