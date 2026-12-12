# SEPTA Holiday Bus Tracker

Track SEPTA's decorated holiday buses in real-time across Philadelphia. See where they are now and where they're heading next.

![Screenshot](./screenshot.png)

## Repository Structure

```
├── backend/          # Fastify API server
│   ├── bin/          # Scripts (GTFS download)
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

## What the Map Shows

Each vehicle in the fleet is in one of four states:

| State | Meaning | On the map |
| --- | --- | --- |
| In service | On a trip and reporting its position | Marker, route line and stops for the next 30 minutes |
| Parked | Reporting its position but not on a trip: at a depot, on display, or between runs | Marker only, slightly faded |
| Last seen | Stopped reporting, or its position is more than 5 minutes old | Faded marker where it last reported, for up to 18 hours |
| Not out | Hasn't reported since the server started | Listed in the sidebar only |

As a vehicle nears the end of a trip, the start of the next trip it's scheduled to run is drawn as a dashed line.

The last-seen positions are held in memory, so they're forgotten when the server restarts.

## Schedule Data

A copy of SEPTA's schedule is baked into the Docker image when it's built. The server checks for a newer schedule a minute after starting and every six hours after that, and loads it without a restart.

`GET /health` reports how old the live vehicle data is and which schedule is loaded. It returns 200 whenever the server is up, because restarting can't fix a SEPTA outage.

## Tests

```bash
cd backend && npm test          # unit tests (time, fleet, routing, vehicle status)
cd frontend && npm run lint
```

Both run in CI before the image is built.
