# Spec: Festibus catching game

**Status:** Draft for discussion. Nothing here is built yet. Revised December 4, 2026 after SEPTA's prize offer and the phone photo tests.

## Summary

Riders "catch" a Festibus by taking a photo of it while standing near it. The tracker already knows where every decorated vehicle is, so it can check that the rider really was next to the one they claim. Each rider builds a collection of the vehicles they've caught. Riders who catch all of them are entered in a draw for a prize from SEPTA.

The goal is to give people a reason to go and find the vehicles, ride them, and share them.

SEPTA has little capacity to run this, so the design keeps their part small: approve the rules, supply the prizes, and hand them to the winners. The tracker checks every catch on its own.

## Season calendar

The game has to fit the dates SEPTA has set for 2026:

| Dates | What's catchable |
| --- | --- |
| December 3 to 20 | 2 trolleys in service. 8 buses on static display in Center City. |
| December 12 and 13 | People's Choice vote at LOVE Park: Saturday 11 am to 7 pm, Sunday 11 am to 3 pm. |
| December 21 to 31 | All 10 vehicles in service. |

This year's fleet is 10 vehicles: 2 trolleys (Space Galaxy 9027, Independence 250 9079) and 8 buses. Allegheny 3419 re-entered on December 4. The LUCY bus 4627 is not taking part.

Two consequences:

- Photos of buses on display do not count toward the draw. They earn a stamp instead (see [The LOVE Park stamp](#the-love-park-stamp)).
- All 10 can only be caught on the road from December 21, so the collection is finished in the last stretch of the season.

Proposed dates, for SEPTA to confirm:

| What | When |
| --- | --- |
| Last day a catch counts | Thursday, December 31, 11:59 pm |
| Last day to add photos and enter the draw | Sunday, January 3, 11:59 pm |
| Draw | Monday, January 4 |
| Winner list to SEPTA | By Tuesday, January 5 |

The gap between the first two rows lets a photo taken on the last night still be added over the weekend.

## Getting started

A rider's first tap on **Catch** opens a short start screen, once:

1. **How it works**, in three lines, with the photo step worded for their phone (see [Photos and location](#photos-and-location)).
2. **Age.** A tick box: "I am 13 or older." Without it the game does not start. A younger child can hunt with a parent, on the parent's phone, as the parent's entry.
3. **Start.** The button that asks the browser for location access. Browsers only show that prompt after a tap, and asking here means it is settled before the rider is standing in front of a trolley.
4. **Save your progress** (optional): an email address. See [Players and saving progress](#players-and-saving-progress).

The age line exists because every player sends photos with a location, not only the ones who leave contact details. One gate for everyone is simpler than separate rules.

## How a catch works

1. The rider taps **Catch** on the map.
2. The app shows the Festibuses that are close enough to catch. If there are none, it says how far away the nearest one is.
3. The rider picks one and adds a photo: taken now, or picked from their photo library.
4. The app sends the photo, the browser's location and the chosen vehicle to the server.
5. The server works out where and when the photo was taken (see below), checks the catch (see [Checking a catch](#checking-a-catch)) and, if it passes, adds the vehicle to the rider's collection.

The rider picks the vehicle, and each catch covers one vehicle. Location alone can't tell which bus is in the photo when several are parked together, and a single photo shouldn't catch all eight buses on display.

## Photos and location

One rule for every phone: **use the photo's own location and time when it has them. Otherwise use the browser's location at the moment of upload, and treat the catch as happening now.**

That rule matters because phones differ in what survives a web upload. From tests on December 3:

| Phone | Photo taken from the page's camera | Photo picked from the library |
| --- | --- | --- |
| Android | Keeps its location | Loses its location |
| iPhone (iOS 18.7, inside an app's web view) | Loses location and capture time | Keeps location, GPS time and capture time |

So the flow differs a little by phone:

- **Android:** the page opens the camera directly. That photo carries its own location.
- **iPhone:** the page cannot remove the "Take Photo" choice from the picker, and that path drops location. We don't fight it. A photo taken in the page counts by the browser's location. A photo picked from the library counts by its own.

Library photos also let a rider catch now and upload later: at a stop with no signal, or at home that evening. The server checks such a photo against where the vehicle was at the photo's own time, which is why the position history below is kept for the season and not for minutes.

A photo with no location of its own and no browser location can't be checked, and the app says so plainly.

Not yet tested: plain Safari on iPhone, and the current Android photo picker. Both need a run before launch.

## Checking a catch

The server accepts a catch when all of these are true:

- The game is running (between its start and end dates).
- The vehicle is in this year's fleet.
- The location is accurate enough. A browser reading with an error of more than 100 meters is rejected, with a prompt to try again outdoors.
- The rider was within **150 meters** of the vehicle's track during a window around the time of the photo: from 3 minutes before to 1 minute after.
- The photo's time, when it has one, is inside the game's dates and not in the future. A photo may be added after the last catch day, up to the upload deadline, as long as it was taken in time.
- The rider hasn't already caught this vehicle.
- The photo is an image and is under the size limit.

All of the numbers are settings, so they can be tuned once real catches come in.

### Why a window and not a single moment

SEPTA's position feed is not instant. Positions are typically about 20 seconds old, and a vehicle can go a few minutes between updates. A moving bus can travel several blocks in that time. So the check compares the rider's location against the path the vehicle took over the window, joining its reported positions with straight lines, not just the latest point.

### Position history

The tracker only keeps each vehicle's latest position today. The game needs a history: every reported position for each Festibus, kept for the whole season so that a library photo from last week can still be checked. That's small (10 vehicles, one point every 5 seconds at most, and nothing stored when a vehicle hasn't moved).

The tracker team also archives all of SEPTA's realtime feeds separately. That archive isn't needed for the game, but it could be used to re-check a disputed catch.

### Parked vehicles and displays

A parked vehicle that is still reporting its position is catchable like any other.

If a vehicle is switched off while on display, it stops reporting. The tracker then shows it at its last known position for up to 18 hours. A catch against a last-seen position is accepted only when the vehicle was parked (not on a trip) when it last reported, since a parked vehicle is probably still there and a moving one probably isn't.

Buses on display for days will be switched off for longer than 18 hours. A photo of one of them is a stamp, not a catch.

### The LOVE Park stamp

The 8 buses stand together at LOVE Park on December 12 and 13 for the People's Choice vote. Catching all of them in one visit would make the draw too easy, so those photos don't count toward it. They still earn something:

- Each card has two marks. **Met at LOVE Park** is a stamp. **Caught on the road** is the catch that counts.
- A photo of a bus on display stamps its card and reveals it early: the bus, its theme and its district, where an uncaught card is only a silhouette.
- A stamp needs no location check, because nothing rides on it. Any photo can earn one, taken that day or added later, on any phone.
- That means the display can be used before the game is live: a sign can ask visitors to take a photo of each bus and add them when the game opens.
- The stamp screen can link to SEPTA's People's Choice vote.

A visitor leaves with 8 cards started and a reason to find the buses moving after December 21.

### What the check can't do

- **It doesn't look at the photo.** It proves the rider was near the vehicle, not that the vehicle is in the picture.
- **Location can be faked.** A determined person can spoof their phone's location or edit a photo's data.

Because the prize is a draw with real value, a person looks at each drawn winner's ten photos before the name goes to SEPTA. That is ten photos three times, not a review of every catch.

## Players and saving progress

**Play needs no account. Saving progress is offered, by email.**

- On a rider's first catch, the server creates a player and gives the browser a random secret token. The browser keeps it and sends it with each request.
- The collection lives on the server, tied to that token. Clearing browser data loses the token, so the game offers ways to get back in.

Ways to keep a collection:

- **"Email me my progress."** Offered on the start screen and again right after the first catch, when the rider has something to lose. The server sends one email with a personal link. Opening it on any phone restores the collection. Entering the same address again sends the link again.
- **The photos themselves.** Every catch stores its photo on the server. A collection can be rebuilt from them even for a rider who left no contact details, if they can show the same photos.

No phone numbers are collected to play or to save progress. Texting codes needs a registered sender and costs money per message, and a number that is stored but never verified proves nothing. Email does the job with neither problem.

## The prize draw

SEPTA has offered **3 SEPTA Store gift cards**, drawn at random among the riders who prove they found every vehicle (offered December 4).

- **Who is in the draw:** every player who has caught all 10 vehicles by the end date and has entered. One entry per person.
- **Entering:** when a collection is complete, the app asks for what the draw needs: a name, an email address to be reached at, and a tick box for "I am 18 or older" (SEPTA to confirm the age).
- **Drawing:** after the game closes, the server picks 3 entries at random, plus a few alternates. A person on the tracker team looks at each winner's photos. The tracker team sends SEPTA a short list: name and contact detail for each winner.
- **SEPTA's part:** approve the rules beforehand, and get the gift cards to the winners.

There are no tiers of rewards. Earlier drafts proposed discount codes at one, two and nine catches; SEPTA's offer replaces that. Progress still shows in the app (first catch, both trolleys, all ten) as badges with no prize attached.

A draw with a prize needs official rules. Whether SEPTA's lawyers must review them is a question for SEPTA (see [Open questions](#open-questions)).

## What riders see

- **Catch button** on the map, shown while the game is running.
- **The vehicle list becomes the capture sheet.** Once a rider has started, each row in the existing list gains a caught mark and a small thumbnail of their photo. Uncaught rows look as they do today. This is the cheap first step and it needs no new screen.
- **Cards.** Each card can carry a LOVE Park stamp, a road catch, or both. Tapping a caught row opens a card: the rider's photo, the vehicle's theme and district, and when and where they caught it. Tapping an uncaught row shows the vehicle as a silhouette with its theme. The cards can have the feel of a collecting game, with a frame, a number out of ten and a little shine on a new catch, while the art, names and wording stay our own.
- **Progress:** "4 of 10", and the draw entry once all ten are caught.
- **Catch result:** a celebration when it works. When it doesn't, a plain reason ("You're about 400 m from the nearest Festibus").
- **Share:** a button to share the rider's photo with a caption through the phone's share sheet.

Photos are private in version 1. Only the rider who took a photo sees it, plus the person who reviews a drawn winner. A public gallery would need someone to review photos first, since they will often include other people.

## Technical design

### Storage

The tracker is stateless today: one pod, everything in memory. The game needs data that survives restarts.

- **Database:** SQLite, in a file on a persistent volume. One pod and a few thousand players don't need a database server.
- **Photos:** object storage (an S3-compatible bucket). The server reads the photo's location and time first, then stores a copy with that data stripped. Photos are resized to about 1600 pixels on the long side. Resizing happens on the server, or in the browser only after the location has been read, because resizing in the browser throws the photo's location away.

The same volume would also solve [#8](https://github.com/JarvusInnovations/septa-holiday-bus-tracker/issues/8) (last-seen positions are lost on restart).

Tables:

| Table | Holds |
| --- | --- |
| `players` | id, hashed token, created time, age confirmed, email (optional) |
| `catches` | player, vehicle, time, location and where it came from (photo or browser), accuracy, distance to vehicle, photo key |
| `stamps` | player, vehicle, display, time added, photo key |
| `positions` | vehicle, time, latitude, longitude, whether it was on a trip |
| `draw_entries` | player, name, contact detail, age confirmed, entered time, drawn or alternate |

A player can have only one catch per vehicle; the database enforces this.

### API

| Endpoint | Purpose |
| --- | --- |
| `GET /api/game` | Game settings and the caller's collection and progress |
| `POST /api/game/start` | Record the age confirmation and create the player |
| `POST /api/game/nearby` | Given a location, list the vehicles close enough to catch, or the distance to the nearest |
| `POST /api/game/catches` | Submit a catch: vehicle, browser location and accuracy if any, and the photo |
| `POST /api/game/stamps` | Add a display photo for a vehicle. No location check |
| `GET /api/game/photos/:id` | The caller's own photo |
| `POST /api/game/save` | Attach an email and send the progress link |
| `GET /api/game/restore/:token` | Open a progress link and restore the collection in this browser |
| `POST /api/game/enter` | Enter the draw with a completed collection |

Requests are rate-limited per player and per network address. The progress email is limited per address so the form can't be used to send mail at someone.

### Settings

The game is switched on in `backend/config/fleet.json`, next to the fleet:

```json
"game": {
  "startsAt": "TK",
  "endsAt": "2026-12-31T23:59:59-05:00",
  "uploadsEndAt": "2027-01-03T23:59:59-05:00",
  "catchRadiusMeters": 150
}
```

With no `game` block, the game is off and the tracker behaves as it does today.

### New pieces of code

| Piece | Where | What it does |
| --- | --- | --- |
| Position history | `backend/lib/position-history.js` | Records each poll's Festibus positions for the season |
| Photo data | `backend/lib/photo-meta.js` | Reads a photo's location and time, and strips them from the stored copy |
| Catch check | `backend/lib/catch-check.js` | The rules in [Checking a catch](#checking-a-catch), as a pure function with unit tests |
| Game store | `backend/lib/game-store.js` | SQLite access for players, catches and draw entries |
| Game routes | `backend/routes/game.js` | The API above |
| Start screen and catch flow | `frontend/src/game/` | Start screen, catch button, vehicle picker, photo step per phone, result |
| Capture sheet and cards | `frontend/src/game/` | The caught marks in the vehicle list and the cards |

The catch check is the part most likely to be wrong, and it is easy to test without a phone: feed it a recorded vehicle track, a location and a time.

### Deployment changes

- A persistent volume for the SQLite file.
- A bucket and its credentials, as a sealed secret.
- An email sending service and its credentials, and a from-address SEPTA is content with.
- The pod stays at one replica. SQLite on a volume doesn't support more.

## Privacy

- Playing collects a random token, a location and time for each catch, and the rider's photos. Nothing identifies a rider unless they choose to save progress or enter the draw.
- Players confirm they are 13 or older before the game starts.
- The browser's location is only read when the rider taps Catch. The game doesn't track riders in the background.
- Photos are private and their embedded location data is removed from the stored copy.
- Email addresses are used only to restore a collection and to reach draw winners. The start screen says so.
- Contact details are deleted when the season's draw is settled. All other game data is deleted a set time after the season ends (proposed: 60 days), apart from anonymous totals.
- The site needs a short privacy notice and a game rules page before launch.

## Phases

1. **Core game.** Position history, photo data, catch check, start screen with the age gate, anonymous players, catch flow, the capture sheet in the vehicle list. This is useful by itself and can launch as soon as it's ready.
2. **Keeping progress and the draw.** The progress email, draw entry, and the draw itself. Depends on the answers below.
3. **Cards and later ideas.** The cards, a reviewed public gallery, per-vehicle catch counts ("caught 1,204 times").

The realistic target is to have phase 1 live before the buses enter service on December 21.

## Open questions

For SEPTA:

1. Who signs off on the game and its rules, and do SEPTA's lawyers need to review rules for a prize draw?
2. Is 18 or older right for winning? Are SEPTA employees and their families eligible?
3. Is December 31 the last day the decorated vehicles run, and are the proposed dates right?
4. Is SEPTA comfortable with the LOVE Park stamp, and with a sign or mention at the display?
5. Is SEPTA comfortable with a game that collects photos and locations running on a `septa.mobi` address, when the tracker calls itself unofficial? Who owns the privacy notice?
6. May the progress email come from an address on the tracker's own domain?

For us:

1. **The name.** "Catch 'em all" is closely tied to a Pokémon trademark. A public name should avoid it; "Spot them all" or "Festibus Spotter" would work.
2. The start date.
3. Which object storage and email service, and who pays for them?
4. SEPTA is owed a short written description of the mechanics (promised December 4). It should be cut from this spec once the questions above are settled.
