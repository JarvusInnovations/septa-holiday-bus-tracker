# Spec: Festibus catching game

**Status:** Draft for discussion. Nothing here is built yet.

## Summary

Riders "catch" a Festibus by taking a photo of it while standing near it. The tracker already knows where every decorated vehicle is, so it can check that the rider really was next to the one they claim. Each rider builds a collection of the vehicles they've caught, and catching enough of them unlocks a reward from SEPTA.

The goal is to give people a reason to go and find the vehicles, ride them, and share them.

## Season calendar

The game has to fit the dates SEPTA has set for 2026:

| Dates | What's catchable |
| --- | --- |
| December 3 to 20 | 2 trolleys in service. 7 buses on static display in Center City on some nights. |
| December 21 to 31 | All 9 vehicles in service. |

Two consequences:

- Before December 21, a rider can only catch the buses at a display event. Those nights are the big "catch seven at once" moment and the game should treat them as one.
- A "who catches the most by a date" contest doesn't work for most of the season, because only two vehicles are moving. Tiers work better (see [Rewards](#rewards)).

## How a catch works

1. The rider taps **Catch** on the map.
2. The app asks the browser for the rider's location.
3. The app shows the Festibuses that are close enough to catch. If there are none, it says how far away the nearest one is.
4. The rider picks one and takes a photo with their phone camera.
5. The app sends the photo, the location and the chosen vehicle to the server.
6. The server checks the catch (see [Checking a catch](#checking-a-catch)) and, if it passes, adds the vehicle to the rider's collection.

The rider picks the vehicle, and each catch covers one vehicle. Location alone can't tell which bus is in the photo when several are parked together, and a single photo shouldn't catch all seven buses at a display night.

### Live catches only, at first

Version 1 only accepts photos taken in the app, at that moment. The location comes from the browser, not from the photo.

Uploading an older photo from the camera roll is left for later. It depends on the location stored inside the photo file, and that is unreliable: phones often remove it when a photo is picked in a web page. This needs testing on iPhone and Android before we promise it.

## Checking a catch

The server accepts a catch when all of these are true:

- The game is running (between its start and end dates).
- The vehicle is in this year's fleet.
- The rider's location is accurate enough. A reading with an error of more than 100 meters is rejected, with a prompt to try again outdoors.
- The rider was within **150 meters** of the vehicle's track during a window around the time of the photo: from 3 minutes before to 1 minute after.
- The rider hasn't already caught this vehicle.
- The photo is an image and is under the size limit.

All of the numbers are settings, so they can be tuned once real catches come in.

### Why a window and not a single moment

SEPTA's position feed is not instant. Positions are typically about 20 seconds old, and a vehicle can go a few minutes between updates. A moving bus can travel several blocks in that time. So the check compares the rider's location against the path the vehicle took over the window, joining its reported positions with straight lines, not just the latest point.

### Position history

The tracker only keeps each vehicle's latest position today. The game needs it to keep a short history: every reported position for each Festibus, for the last 72 hours. That's small (9 vehicles, one point every 5 seconds at most, and nothing stored when a vehicle hasn't moved).

Jarvus also archives all of SEPTA's realtime feeds separately. That archive isn't needed for live catches, but it could be used later to re-check disputed catches or to verify camera-roll uploads from days earlier.

### Parked vehicles and display nights

A parked vehicle that is still reporting its position is catchable like any other.

If a vehicle is switched off while on display, it stops reporting. The tracker then shows it at its last known position for up to 18 hours. A catch against a last-seen position is accepted only when the vehicle was parked (not on a trip) when it last reported, since a parked vehicle is probably still there and a moving one probably isn't.

### What the check can't do

- **It doesn't look at the photo.** It proves the rider was near the vehicle, not that the vehicle is in the picture.
- **Location can be faked.** A determined person can spoof their phone's location.

Both are acceptable if rewards are modest. If a reward is valuable, a person should look at the winner's photos before it's handed over.

## Players and sign-in

**Recommendation: play without an account, and ask for a phone number only when claiming a reward.**

- On a rider's first catch, the server creates a player and gives the browser a random secret token. The browser keeps it and sends it with each request. No name, phone number or email is collected to play.
- The collection lives on the server, tied to that token. Clearing browser data loses it.
- To claim a reward, or to move a collection to another device, the rider verifies a phone number with a texted code. The number is then attached to the player.

Why not phone sign-in up front, as first proposed:

- Most players will never win anything, so there's no reason to collect their number.
- Every text message costs money and needs an SMS provider account.
- Families will play this, and collecting phone numbers from children raises legal questions (see [Open questions](#open-questions)).
- It adds a step before the fun part.

If SEPTA would rather hand out rewards another way (for example, showing a completed collection at the SEPTA store), phone verification may not be needed at all.

## Rewards

Tiers, not a race:

| Tier | Requirement | Reward |
| --- | --- | --- |
| First catch | Catch any 1 vehicle | A badge in the app |
| Trolley spotter | Catch both trolleys | To be decided |
| Caught them all | Catch all 9 | To be decided |

One suggestion from the brainstorm: completing a tier unlocks a discount code for the SEPTA store. That is simpler than a prize draw, which would probably need official contest rules and legal review. It also keeps the value low enough that cheating isn't worth it.

How codes are issued depends on what the store supports:

- **One shared code per tier.** Simplest, but it can be passed around.
- **A list of single-use codes** supplied by SEPTA. The server hands out one per player.

## What riders see

- **Catch button** on the map, shown while the game is running.
- **Collection** in the sidebar: nine cards, one per vehicle, with its theme and district. Caught vehicles show the rider's own photo and the date; uncaught ones are greyed out.
- **Progress** toward each tier, and the reward once it's unlocked.
- **Catch result:** a celebration when it works. When it doesn't, a plain reason ("You're about 400 m from the nearest Festibus").
- **Share:** a button to share the rider's photo with a caption through the phone's share sheet.

Photos are private in version 1. Only the rider who took a photo sees it. A public gallery would need someone to review photos first, since they will often include other people.

## Technical design

### Storage

The tracker is stateless today: one pod, everything in memory. The game needs data that survives restarts.

- **Database:** SQLite, in a file on a persistent volume. One pod and a few thousand players don't need a database server.
- **Photos:** object storage (an S3-compatible bucket). Photos are resized in the browser before upload to about 1600 pixels on the long side, and the server strips any location data from the file before storing it.

The same volume would also solve [#8](https://github.com/JarvusInnovations/septa-holiday-bus-tracker/issues/8) (last-seen positions are lost on restart).

Tables:

| Table | Holds |
| --- | --- |
| `players` | id, hashed token, created time, verified phone (optional) |
| `catches` | player, vehicle, time, rider location and accuracy, distance to vehicle, photo key |
| `positions` | vehicle, time, latitude, longitude, whether it was on a trip |
| `reward_codes` | tier, code, player it was given to (if single-use codes are used) |

A player can have only one catch per vehicle; the database enforces this.

### API

| Endpoint | Purpose |
| --- | --- |
| `GET /api/game` | Game settings and the caller's collection and progress |
| `POST /api/game/nearby` | Given a location, list the vehicles close enough to catch, or the distance to the nearest |
| `POST /api/game/catches` | Submit a catch: vehicle, location, accuracy, time and photo |
| `GET /api/game/photos/:id` | The caller's own photo |
| `POST /api/game/verify/start` and `/verify/check` | Text a code to a phone number and confirm it |
| `POST /api/game/claim` | Get the reward for a completed tier |

Requests are rate-limited per player and per network address.

### Settings

The game is switched on in `backend/config/fleet.json`, next to the fleet:

```json
"game": {
  "startsAt": "2026-12-03T00:00:00-05:00",
  "endsAt": "2026-12-31T23:59:59-05:00",
  "catchRadiusMeters": 150
}
```

With no `game` block, the game is off and the tracker behaves as it does today.

### New pieces of code

| Piece | Where | What it does |
| --- | --- | --- |
| Position history | `backend/lib/position-history.js` | Records each poll's Festibus positions and prunes old ones |
| Catch check | `backend/lib/catch-check.js` | The rules in [Checking a catch](#checking-a-catch), as a pure function with unit tests |
| Game store | `backend/lib/game-store.js` | SQLite access for players, catches and codes |
| Game routes | `backend/routes/game.js` | The API above |
| Catch flow | `frontend/src/game/` | Catch button, vehicle picker, camera capture, result |
| Collection | `frontend/src/game/` | The cards in the sidebar |

The catch check is the part most likely to be wrong, and it is easy to test without a phone: feed it a recorded vehicle track and a rider location.

### Deployment changes

- A persistent volume for the SQLite file.
- A bucket and its credentials, as a sealed secret.
- If phone verification is used: an SMS provider account and its credentials.
- The pod stays at one replica. SQLite on a volume doesn't support more.

## Privacy

- Playing collects a random token, the rider's location at the moment of each catch, and their photos. Nothing identifies them unless they verify a phone number.
- Location is only read when the rider taps Catch. The game doesn't track riders in the background.
- Photos are private and their embedded location data is removed.
- All game data is deleted a set time after the season ends (proposed: 60 days), apart from anonymous totals.
- The site needs a short privacy notice and game rules page before launch.

## Phases

1. **Core game.** Position history, catch check, anonymous players, catch flow, collection, in-app badges. No rewards and no phone numbers. This is useful on its own and can launch as soon as it's ready.
2. **Rewards.** Tiers, codes, and phone verification if SEPTA wants it. Depends on the answers below.
3. **Later ideas.** Camera-roll uploads, a reviewed public gallery, per-vehicle catch counts ("caught 1,204 times"), a countdown to display nights.

Phase 1 is roughly a week of work. The realistic target is to have it live before the buses enter service on December 21, and earlier if a display night is close.

## Open questions

For SEPTA:

1. Who signs off on the game and its rules?
2. What rewards are available, and how many of each?
3. Can the SEPTA store issue discount codes, shared or single-use?
4. When and where are the display nights?
5. Are Allegheny 3416 and the Germantown LUCY bus 4627 taking part this year?
6. Is SEPTA comfortable with a game that collects photos and locations running on a `septa.mobi` address, when the tracker calls itself unofficial? Who owns the privacy notice?
7. Does anything need legal review: reward terms, players under 13, phone numbers?

For us:

1. **The name.** "Catch 'em all" is closely tied to a Pokémon trademark. A public name should avoid it; "Spot them all" or "Festibus Spotter" would work.
2. Play without an account (recommended above), or phone sign-in from the start?
3. Do we want photos reviewed before any reward is given?
4. Which object storage and SMS provider, and who pays for them?
