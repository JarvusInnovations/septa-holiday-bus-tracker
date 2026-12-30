# Spec: Festibus Spotter

**Status:** Approved by SEPTA on December 10, 2026 and being built. Version 1 is scoped by [Decisions for version 1](#decisions-for-version-1), which wins wherever an older passage disagrees.

## Decisions for version 1

Settled on December 12, 2026. SEPTA approved the game as described to it and set the eligibility rule. The rest are the tracker team's own calls, made to keep the first version simple and live before the buses enter service on December 21.

1. **Name.** The game is called **Festibus Spotter** everywhere a rider sees it. "Catch" stays as the verb. The phrase "catch 'em all" appears nowhere in the app.
2. **Eligibility.** SEPTA's standard for its contests: entrants must be 18 years of age or older at time of entry, and SEPTA employees and their immediate family members are not eligible. The start screen's age box reads "I am 18 or older", and the rules page carries both sentences. A younger rider can hunt with a parent, as the parent's entry.
3. **Rules and privacy.** The tracker team runs the game, so SEPTA's lawyers do not review the rules. The app carries one short page with the rules and the privacy notice, linked from the start screen and from the collection.
4. **Dates.** As in [Season calendar](#season-calendar). The game opens when version 1 is deployed; `startsAt` is set then.
5. **Photo permission box.** Kept as specified, ticked to begin with, since SEPTA approved the game with it.
6. **Display catches are stamps.** A vehicle has a `ridesFrom` date in `fleet.json`. A photo that matches a vehicle before that date is a **display stamp**: it goes through the same flow and the same location check as a catch, puts a "Met at LOVE Park" mark on the vehicle's row and card and reveals the card, and does not count toward the prizes. From its `ridesFrom` date the same vehicle can be caught on the road, and that catch counts. A rider can hold both for one vehicle. There is no separate stamp screen, endpoint or self-declared stamp: no photo is accepted without a location match.
7. **Storage is a bucket; the pod is stateless.** Everything the game keeps lives as objects in one private Google Cloud Storage bucket. There is no database and no volume. At runtime the server only ever reads and writes one player's objects; anything across players (standings, analysis) is done after the fact by listing the bucket.
8. **Email.** A rider can leave an email address, and it is what makes them eligible to win. Version 1 sends no email: the address is stored, and the restore link (`/api/game/save` sending mail, `/api/game/restore/:token`) waits for a mail sender to be chosen. Until then a collection lives in the browser that started it, and the app says so where it asks for the address.
9. **Winners.** The standings are worked out by a command a person runs after entries close, which prints the fixed order. A person on the tracker team reviews the winners' photos and emails the winners by hand. No winner email is sent by the server, and the standings object holds only the fixed order.
10. **Cards.** Version 1 has the capture sheet in the vehicle list and a simple card (the rider's photo, the vehicle's theme and district, when and where). Frames, shine and badges come later.
11. **Two switches: the game is on, and the game is public.** The backend game is on when the `game` block is configured, storage is configured and the time is inside its dates. `startsAt` is set to December 12, 2026, so the deployed backend accepts catches as soon as the bucket is wired. The game is **public** only when the server's `GAME_PUBLIC` environment variable is `1` or `true`; `GET /api/game` reports it. While the game is on but not public, the page shows no trace of it (no Catch button, no marks in the list, no rules link) unless it was opened with `?spotter=preview`, which the browser remembers for the visit. With it the whole game works as it will for everyone, against production data, with a small "Preview" tag in the game's own screens. When the game is public, everyone sees it and the parameter does nothing. The preview flag is a switch on what the page shows, not a security boundary: the API is not gated by it, and catches made in preview are real catches in the bucket. Launching for everyone is setting `GAME_PUBLIC` and restarting.
12. **Test mode.** A tester can open `?spotter=test&bus=<vehicleId>&at=<lat>,<lon>` to place one fleet vehicle at given coordinates, for their own browser and their own catch check only. The map in that browser shows the vehicle there with a TEST pill, and the game's screens say Test with a button to leave; nothing changes for anyone else, and no position history is written. A catch made this way is a **test catch**: stored with `test: true`, shown in the tester's collection with a TEST mark, and excluded from progress and the standings exactly as display stamps are. A later real catch of the same vehicle and kind replaces a test catch, the one case where a catch object is overwritten (guarded by the test catch's version); everything else stays create-only. This is public knowledge, since the repository is public, and that is fine: a test catch can never count toward a prize, so the override yields nothing to a cheater, and a tester can try the game from anywhere without standing next to a bus. `GAME_TEST_MODE=false` refuses the override on the server without a release.

## Summary

Festibus Spotter is a photo game in the tracker. Riders "catch" a Festibus by taking a photo of it while standing near it. The tracker already knows where every decorated vehicle is, so it can tell which one the rider was next to. The rider does not say which vehicle it is; the tracker works that out from where and when the photo was taken. Each rider builds a collection of the vehicles they've caught. The three riders who catch the most win a prize from SEPTA, with a random draw to settle ties.

The goal is to give people a reason to go and find the vehicles, ride them, and share them.

SEPTA has little capacity to run this, so the design keeps their part small: supply the prizes and hand them to the winners. The tracker team runs the game and checks every catch on its own.

## Season calendar

The game has to fit the dates SEPTA has set for 2026:

| Dates | What's catchable |
| --- | --- |
| December 3 to 20 | 2 trolleys in service. 8 buses on static display in Center City. |
| December 12 and 13 | People's Choice vote at LOVE Park: Saturday 11 am to 7 pm, Sunday 11 am to 3 pm. |
| December 21 to 31 | All vehicles in service. |

This year's fleet is 9 vehicles: 2 trolleys (Space Galaxy 9027, Independence 250 9000) and 7 buses. It opened with 10; Allegheny's bus 3416 has since withdrawn (see [Progress](#what-riders-see) for catches of it). The LUCY bus 4627 is not taking part.

The game opens when version 1 is deployed, on December 12, while the 8 buses are on display at LOVE Park. A photo of a bus before its `ridesFrom` date (December 21) is a display stamp, not a catch (see [Display stamps](#display-stamps)). The trolleys are already in service, so they are caught on the road from the start. The whole fleet can only be caught on the road from December 21, so the standings are decided in the last stretch of the season.

The game's dates:

| What | When |
| --- | --- |
| Game opens | When version 1 is deployed (`startsAt`) |
| Last day a catch counts | Thursday, December 31, 11:59 pm |
| Last day to add photos or an email address | Sunday, January 3, 11:59 pm |
| Winners picked and emailed | Monday, January 4 |
| Winners reply by | Thursday, January 7 |
| Winner list to SEPTA | Friday, January 8. Later for a prize that moves on to another rider. |

The gap between the second and third rows lets a photo taken on the last night still be added over the weekend.

## Getting started

A rider's first tap on **Catch** opens a short start screen, once:

1. **How it works**, in three lines, with the photo step worded for their phone (see [Photos and location](#photos-and-location)).
2. **Age.** A tick box: "I am 18 or older." It starts ticked, like the photo permission box, and the rider can untick it. Without it the game does not start, and the server refuses a start that doesn't confirm it. A younger rider can hunt with a parent, on the parent's phone, as the parent's entry.
3. **Photo permission:** a tick box, on by default, that the rider can untick: "SEPTA may use my photos, with nothing that identifies me." It can be changed later from the collection. It starts ticked because these are photos of buses, and most riders will be glad to share them.
4. **Your email** (optional): the address is what makes the rider eligible for a prize, and it is how a winner is reached. It can be added later. The screen says that an email is needed to win, and that for now the collection is kept in this browser. See [Players and saving progress](#players-and-saving-progress).
5. **Rules.** A link to the page with the rules and the privacy notice.
6. **Start.** When the start screen was opened by tapping Catch, Start goes straight on into the photo step (the camera, or the picker, exactly as Catch does for a rider who has started), in the same tap: the rider never has to tap Catch a second time. Browsers only open a file picker from a tap, so Start opens it and does nothing else in that tap; it creates the player while the rider takes the photo, and the photo is sent once the player exists. Opened any other way (from the vehicle list), Start creates the player and returns to the map. Start does not ask for location: see [Asking for location](#asking-for-location).

Before a rider has started, an animated pointer anchored to the Catch button says to tap it to start playing. It follows the button's real position, sits below the vehicle cards and clear of the map controls, holds still for riders who ask for reduced motion, and goes away for good once the rider has started, or for the visit if they close it.

The age line exists because every player sends photos with a location, not only the ones who leave contact details. One gate for everyone is simpler than separate rules.

## How a catch works

1. The rider taps **Catch** on the map and adds a photo: taken now, or picked from their photo library. Nothing stands between the tap and the camera.
2. The app reads the photo's own location and time. Only when the photo has none does it ask for the phone's location (see [Asking for location](#asking-for-location)). It sends the photo, with the phone's location if it asked, to the server.
3. The server works out where and when the photo was taken (see below) and finds the Festibuses that were close enough at that time (see [Checking a catch](#checking-a-catch)).
4. **One vehicle matches:** that is the catch. It is added to the rider's collection.
5. **More than one matches:** the catch is **not done yet**, and the app says so in its headline. It shows the rider's own photo large, and lists only the matching vehicles as big rows with each vehicle's name, theme tag, color and district. There is no celebration until a choice is made; then the usual catch or stamp result follows. Closing without choosing asks once whether to give up the photo, which deletes it, or to pick later, which leaves it waiting. A choice left waiting (the rider closed the page, or walked away) leads: opening the game shows it first, and Catch shows it instead of starting a new photo. While one waits, a reminder with the photo's thumbnail sits above Catch, as the move to make, and says how many are waiting when there are several; they are stepped through one at a time, oldest first, each on the same choice screen a fresh photo gets. At LOVE Park the buses stand 11 to 16 meters apart, so nearly every photo there needs this choice.
6. **None matches:** nothing is caught, and the app says how far away the nearest one was.

The rider does not pick the vehicle in the usual case. An earlier draft made them choose from a list before the photo; that was a step in the way of the camera, and the server already has what it needs to decide. The pick survives only as a tiebreak, because location alone can't tell which vehicle is in the photo when two are side by side. Each photo catches one vehicle, so a single photo never catches everything parked at a depot or a display.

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

### Asking for location

**The camera comes first, and the phone's location is asked for only when it is needed, after the photo.** A tap on Catch, or on Start from the start screen, opens the camera or picker and does nothing else. An earlier version also asked for location in that tap, so it would be settled before the rider stood in front of a trolley; on a real phone the two prompts collided, the location prompt opening on top of the camera. The picker can't wait for the location answer instead, because browsers open a file picker only during a tap, and by the time a permission prompt is answered the tap is spent.

So, when the photo comes back:

1. The app reads the photo's own location and time. When it has both, the phone's location is never asked for that catch.
2. When it hasn't, the app asks the browser for a fresh, accurate reading (high accuracy, a 20-second limit once allowed, nothing older than 5 seconds). It says why, in plain words, while the prompt is up and the reading arrives: the photo has no location in it, so the phone's location is needed to check this catch. If location is already allowed, the reading is taken silently with no extra screen.
3. If location is refused, or no reading comes, the photo is kept and the app explains how to fix it: allow location for this site in the browser, or add a photo from the library that has its location. Trying the location again doesn't need a new photo.

A catch checked by the browser's location counts as happening when it is uploaded, so the seconds the prompt takes never make it late. The vehicle's track is checked from 3 minutes before the upload to 1 minute after, which covers a photo taken a moment before.

Not yet tested: plain Safari on iPhone, and the current Android photo picker. Both need a run before launch.

## Checking a catch

The server accepts a catch when all of these are true:

- The game is running (between its start and end dates).
- The location is accurate enough. A reading with an error of more than 100 meters is rejected, with a prompt to try again outdoors.
- A vehicle in this year's fleet was within **150 meters** of the rider during a window around the time of the photo: from 3 minutes before to 1 minute after. The distance is measured to the vehicle's track over that window. Every fleet vehicle that passes this test is a match; the rider is asked to choose only when there is more than one.
- The photo's time, when it has one, is inside the game's dates and not in the future. A photo may be added after the last catch day, up to the upload deadline, as long as it was taken in time.
- The rider hasn't already caught the matched vehicle. When several match, ones already caught are left out of the choice.
- The photo is an image and is under the size limit.

All of the numbers are settings, so they can be tuned once real catches come in.

### Why a window and not a single moment

SEPTA's position feed is not instant. Positions are typically about 20 seconds old, and a vehicle can go a few minutes between updates. A moving bus can travel several blocks in that time. So the check compares the rider's location against the path the vehicle took over the window, joining its reported positions with straight lines, not just the latest point.

### Position history

The tracker only keeps each vehicle's latest position today. The game needs a history: every reported position for each Festibus, kept for the whole season so that a library photo from last week can still be checked. That's small (10 vehicles, one point every 5 seconds at most, and nothing stored when a vehicle hasn't moved).

The tracker team also archives all of SEPTA's realtime feeds separately. That archive isn't needed for the game, but it could be used to re-check a disputed catch.

### Parked vehicles

A parked vehicle that is still reporting its position is catchable like any other.

If a vehicle is switched off while parked, it stops reporting. The tracker then shows it at its last known position for up to 18 hours. A catch against a last-seen position is accepted only when the vehicle was parked (not on a trip) when it last reported, since a parked vehicle is probably still there and a moving one probably isn't. After 18 hours without a report, the vehicle can't be caught until it reports again.

### Display stamps

A vehicle with a `ridesFrom` date is not carrying riders yet. A photo matched to it, taken before that date, is a **display stamp**:

- It goes through the same flow and the same location check as a catch. No photo is accepted without a location match, and the rider never says which bus it is, except to settle a choice between several that matched.
- It puts a "Met at LOVE Park" mark on the vehicle's row and card, and reveals the card. The label is a setting.
- It does not count toward the prizes. The result screen says so plainly, and says the bus can be caught on the road from its `ridesFrom` date.
- From the `ridesFrom` date, a photo of the same vehicle is a road catch, which counts. A rider can hold both a stamp and a road catch for one vehicle, and one of each at most.

### Display positions

A bus on display may be switched off, or may report a position some way from where it actually stands. A vehicle in `fleet.json` can carry a display position: the exact spot it is parked, and when it is there.

When it is there is given by dates, by hours, or both:

- **Dates** (`from` and `until`, Philadelphia days, both included; either may be left out).
- **Hours**: a list of windows, each a Philadelphia date with a wall-clock `from` and `until` (`HH:MM`, 24-hour). A window runs from `from` up to, not including, `until`. The buses leave LOVE Park each night and come back in the morning, so the display holds only during the event's hours.

A display is **active** at a moment when the moment is inside its dates (if given) and inside one of its windows (if it has hours). A display with no hours is active all day on its dates, as before.

A window can carry its own `lat` and `lon`, which replace the block's position for that window only. The buses may come back in a different order each morning, so each day's spots can be recaptured without touching the day before.

A vehicle snaps to its display position only when both hold:

- the display is active, and
- the vehicle's latest reported position is within a radius of the display position (a setting, 300 meters by default), or the vehicle is not reporting a current position at all.

A bus with an active display but reporting from farther away (driving in, driving home, moved elsewhere) is shown and checked at its real reported position. When the display is not active, at night or on a day with no window, nothing snaps, however close the bus is. The vehicle is then exactly where its feed says, or not reporting, as if it had no display position. A photo taken at LOVE Park at night matches a bus only if the bus is really there by its own reports.

While a vehicle is snapped, the map shows it at its display position, as parked. The catch check follows the same rule, evaluated at the photo's time: when the rule held then, the display position is the vehicle's location for the whole window; otherwise its real track is used.

With no display position nothing changes. Adding one is a change to `fleet.json` only.

### What the check can't do

- **It doesn't look at the photo.** It proves the rider was near the vehicle, not that the vehicle is in the picture.
- **Location can be faked.** A determined person can spoof their phone's location or edit a photo's data.

Because the prizes have real value, a person looks at each winner's photos before that winner is emailed. That is at most ten photos for each of three riders, not a review of every catch. A catch whose photo plainly does not show the vehicle is removed, and the standings are worked out again.

## Players and saving progress

**Play needs no account. An email address is optional: it is what makes a rider eligible to win.**

- When a rider starts the game, the server creates a player and gives the browser a random secret token. The browser keeps it and sends it with each request.
- The collection lives on the server, tied to that token. Clearing browser data, or switching to another browser or phone, loses the token. In version 1 a collection lives in the browser that started it, and the app says so where it asks for an email address.

The email address:

- Is offered on the start screen, again right after the first catch, when the rider has something to lose, and from the collection at any time until entries close. The app says it is needed to win.
- Is stored and checked for a valid form. Version 1 sends no email to it. A winner is emailed by hand by a person on the tracker team (see [Prizes](#prizes)).
- Will later carry a link that restores a collection on another phone, once a mail sender is chosen. That link is not in version 1.

The photos themselves are a second way back: every catch stores its photo on the server, so a collection can be rebuilt by hand, even for a rider who left no contact details, if they can show the same photos.

No phone numbers are collected to play or to save progress. Texting codes needs a registered sender and costs money per message, and a number that is stored but never verified proves nothing. Email does the job with neither problem.

## Prizes

SEPTA has offered **3 SEPTA Store gift cards** (offered December 4). SEPTA proposed drawing them among riders who found every vehicle. This design gives them to the riders who catch the most, so that there are always winners, even if nobody finds all 10. SEPTA approved the game with this rule.

- **Who can enter:** entrants must be 18 years of age or older at time of entry. SEPTA employees and their immediate family members are not eligible.
- **Standings:** riders are ranked by how many different vehicles they caught on the road by the last catch day. Display stamps do not count. Only riders with an email address on file when entries close are ranked.
- **Winners:** the top 3. When riders are tied across the cut, a random draw among the tied riders fills the places that are left. Example: one rider has 9 and ten riders have 8. The rider with 9 wins. The other 2 prizes are drawn among the ten.
- **The order:** after entries close, a person runs the standings command. It writes down one ordered list, by catches and in random order within each tie, and prints it. The first 3 are the winners and the rest are the line behind them. The order is fixed once and recorded, so a prize that moves on goes to a known next rider.
- **Review:** a person on the tracker team looks at each winner's photos before the winner is emailed (see [What the check can't do](#what-the-check-cant-do)).
- **Telling winners:** a person on the tracker team emails each winner by hand. The winner has **3 days** to reply with their name and a confirmation that they are 18 or older and not a SEPTA employee or an immediate family member of one. A winner who does not reply in time, or who is not eligible, loses the prize to the next rider on the list, who gets the same 3 days. The server sends no winner email and does not track replies.
- **One prize per person.**
- **SEPTA's part:** get the gift cards to the winners. The tracker team sends SEPTA each winner's name and email address once they have replied.

There is no entry step. A rider is in the running by playing and leaving an email address. There is no public leaderboard: a rider sees their own count, not other riders'.

There are no tiers of rewards. Earlier drafts proposed discount codes at one, two and nine catches; SEPTA's offer replaces that. Badges for progress (first catch, both trolleys, all ten) come after version 1, with no prize attached.

The tracker team runs the game, so SEPTA's lawyers do not review the rules. The app carries one short page with the rules and the privacy notice.

## What riders see

- **Catch button** on the map, shown while the game is running, with the first-run pointer until the rider starts.
- **Your move.** Wherever the rider must act before anything else happens, one shared signal says so: a ring that pulses out from the thing to tap, drawn outside the layout so nothing moves, still for riders who ask for reduced motion, and on one element at a time. It marks Catch for a new visitor (with the first-run pointer), Start once it can be pressed, the vehicles on the choice screen, the waiting-choice reminder, Try again after a miss or a location that was too rough, and the email field for a rider who has catches but no address on file.
- **Selecting a vehicle that stands close to others** (the buses on display, 11 to 16 meters apart) zooms in until its marker and theme tag stand clear of every vehicle within 150 meters on screen, up to the map's maximum. A vehicle with no close neighbors gets the usual zoom, and a rider already zoomed in further is never zoomed out.
- **Map marks.** For a rider who has started, each vehicle's marker carries a small badge for what they hold: a gold star for a display stamp, a green check for a road catch, both stacked when they hold both. The badge sits off the icon's other side from the theme tag, so markers are no wider on the tag's side. The vehicle's map card adds a line for each (the stamp's label or "Caught", and when), the rider's thumbnail, and for a stamp the hint to catch it on the road from its `ridesFrom` date. The marks change as soon as a catch is made. The thumbnail and a "See your card" button open the rider's card for that vehicle.
- **The vehicle list becomes the capture sheet.** Once a rider has started, each row in the existing list gains a caught mark, a "Met at LOVE Park" mark for a display stamp, and a small thumbnail of their photo. Uncaught rows look as they do today. This needs no new screen.
- **Cards.** Tapping a caught vehicle's thumbnail opens a simple card: the rider's photo, the vehicle's theme and district, and when and where they caught it. Previous and next (buttons, the arrow keys, or a sideways swipe) step through every vehicle in the list's order, wrapping at the ends, with "Card 3 of 10": the rider's own card where they hold one, a silhouette where they don't, so the cards double as what is still to find. Frames, a number out of ten, a little shine on a new catch, badges and silhouettes for uncaught vehicles come later; the art, names and wording stay our own.
- **Progress:** "4 of 10" for road catches, and display stamps as their own smaller count. A catch of a vehicle that has since left the fleet still counts, here and in the standings, and a road catch of one is added to that rider's total ("4 of 10" where others see "of 9"). The vehicle itself is gone from the map, the list and the cards, and can't be caught any more. A rider with no email on file also sees a line saying an address is needed to win, with the field to add one.
- **Checking a photo.** From the moment a photo is chosen until a result, a choice, an error or a location problem replaces it, the checking screen has a light mask with a sweep that keeps moving, and the line "Keep this open while your photo is checked." A tap beside the card does not close it. With reduced motion the mask stands still. The screen is marked busy for screen readers, and the line is announced once.
- **Catch result:** a celebration that names the vehicle when it works. For a display stamp it says plainly that it is a stamp, that it does not count toward the prize, and that the bus can be caught on the road from its `ridesFrom` date. When two were close, a choice that says plainly the catch isn't done until the rider picks one. When nothing matches, a plain reason ("You're about 400 m from the nearest Festibus").
- **Share:** a button to share the rider's photo with a caption through the phone's share sheet, where the phone has one.
- **Rules:** one page with the rules and the privacy notice, linked from the start screen and from the collection.

Photos are not shown to other riders in version 1. The rider who took a photo sees it. The tracker team can see every photo, and looks at winners' photos to check them. SEPTA gets a rider's photos only when that rider left the photo permission box ticked, and then without a name, an email address or a location. A public gallery would need someone to review photos first, since they will often include other people; the same holds for any photo SEPTA chooses to use.

### The crew page

The crews standing with the buses get a page of their own at `/crew`, reachable only by direct link: nothing on the site links to it, and it asks search engines not to index it (`noindex` in the page and an `X-Robots-Tag` header). It is plain and light, for a phone held in one hand, with no map:

- A large QR code for the site (`https://festibuses.septa.mobi/`), black on white with a quiet zone, drawn at build time into the page, with the address in text under it. Tapping it shows it full screen on white, to hold up to a guest.
- A cheat sheet the crew can read out: what the game is, how a guest plays, its two legs (display stamps now, road catches from December 21), what they can win and until when, all as the rules state them. A line for the crew says that after the contest they get access to the photos guests took of their bus, from guests who left "SEPTA may use my photos" ticked.
- A tally: real catches per vehicle (display stamps and road catches together; test catches and choices still waiting never count), most first, with a total and when it was counted. It refreshes about once a minute. It carries counts only, nothing about any player.

## Technical design

### Storage

The tracker is stateless today: one pod, everything in memory. The game needs data that survives restarts, and keeps it as objects in one private Google Cloud Storage bucket. The pod stays stateless: no database and no volume.

The object names are the schema. Bodies are JSON unless noted.

| Object | Holds |
| --- | --- |
| `players/{playerKey}.json` | One player: created time, the 18-or-older confirmation, photo permission and when it last changed, optional email and when it was saved. `playerKey` is the SHA-256 hex of the player's secret token, so a request's token finds its player with one read, and the token itself is never stored. |
| `catches/{playerKey}/{vehicleId}-{kind}.json` | One catch. `kind` is `road` or `display`. Holds the time, the location and where it came from (photo or browser), accuracy, distance to the vehicle, the vehicle's route, and the photo object names. Written create-only (`ifGenerationMatch: 0`), which is what enforces one catch per player, vehicle and kind, with no read-then-write race. A player's collection is a list of `catches/{playerKey}/`. |
| `photos/{playerKey}/{vehicleId}-{kind}.jpg` and `-thumb.jpg` | The catch's photo, resized to about 1600 pixels on the long side, and a small thumbnail for the vehicle list, both with all metadata stripped. A photo is stored only for an accepted catch. The catch object is written first, so of two racing requests only the winner's photo is written. |
| `pending/{playerKey}/{id}.json`, with `{id}.jpg` and `{id}-thumb.jpg` | A catch waiting on the rider's choice between several vehicles, with its photo. Choosing writes the catch (create-only, as above), copies the photo under `photos/`, and deletes the pending objects; if the rider already holds the chosen vehicle, the pending objects are deleted too. A choice never made stays until the season-end purge. |
| `positions/{vehicleId}/{YYYY-MM-DD}T{HH}.jsonl` | Position history: one object per vehicle per UTC hour, one stay per line (first and last time the vehicle reported from a spot, latitude, longitude, whether it was on a trip, route), filed under the hour the stay began. |
| `standings/order.json` | The fixed order, written once, create-only, by the standings command. |

The server reads the photo's location and time first, then stores a copy with that data stripped. Resizing happens on the server, because resizing in the browser throws the photo's location away.

**Position history** lives in memory, which is the primary copy. The server writes the hours that changed to the bucket about once a minute (rewriting the whole hour object) and on shutdown. On startup it reads back the recent hours, enough for the catch window and the 18-hour last-seen rule, plus each vehicle's latest stay; it reads an older hour when a library photo's time needs it. **A crash can lose up to a minute of history.** That is accepted: a catch in that minute is checked against the positions on either side of the gap.

Reading the history back on startup also solves [#8](https://github.com/JarvusInnovations/septa-holiday-bus-tracker/issues/8) (last-seen positions are lost on restart) while the game is configured.

**Standings** are worked out after the fact by listing `players/` and `catches/`. Nothing at runtime looks across players. Removing a catch after review deletes its catch object and photos, records the removal in the order object, and rewrites the order with the same random draws, so a tie is never reshuffled.

Rate limits are kept in memory.

The server finds its storage from the environment: `GAME_BUCKET` names the bucket, with credentials from Application Default Credentials (`GOOGLE_APPLICATION_CREDENTIALS` pointing at a mounted key file). For local development and tests, `GAME_DATA_DIR` names a local directory that mirrors the object names, with create-only writes done by an exclusive file create. With a game block and neither variable set, the server stops at startup with a message saying so.

### API

| Endpoint | Purpose |
| --- | --- |
| `GET /api/game` | Game status, whether it is public and whether test mode is on, settings, and the caller's collection and progress |
| `POST /api/game/start` | Record the age confirmation, the photo permission and an optional email, and create the player |
| `POST /api/game/catches` | Submit a photo with the browser location and accuracy if any, and a tester's override (`testBus`, `testLat`, `testLon`) if in test mode. Answers with the catch, with a short list to choose from when more than one vehicle matched, or with the distance to the nearest |
| `POST /api/game/catches/:id/choose` | Settle a catch that matched more than one vehicle |
| `DELETE /api/game/catches/:id` | Give up a catch that is waiting on a choice: deletes the pending objects and its photo |
| `GET /api/game/photos/:id` | The caller's own photo, or its thumbnail, for a catch or a catch waiting on a choice |
| `POST /api/game/save` | Attach an email address. Version 1 stores it and sends nothing |
| `POST /api/game/permission` | Change the photo permission |
| `GET /api/crew/tally` | For the crew page: real catches per fleet vehicle (`count`, split into `stamps` and `road`), most first, and a `total`. Counts only, no player data. Counted from the catch object listing, remembering each real catch once read (they are create-only), and cached for 30 seconds and shared by concurrent requests |

The caller is the player whose token is sent in the `Authorization` header. Requests are rate-limited per player and per network address.

### Settings

The game is switched on in `backend/config/fleet.json`, next to the fleet:

```json
"game": {
  "startsAt": "2026-12-12T00:00:00-05:00",
  "endsAt": "2026-12-31T23:59:59-05:00",
  "uploadsEndAt": "2027-01-03T23:59:59-05:00",
  "catchRadiusMeters": 150,
  "winnerReplyDays": 3
}
```

The stamp's label is `displayStampLabel`, "Met at LOVE Park" by default.

A vehicle's display position is set on the vehicle:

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

`from` and `until` are Philadelphia dates and include both days; either can be left out. `hours` is optional: each window is a Philadelphia date and wall-clock times, `until` not included, with an optional `lat` and `lon` for that window. A bad date, a bad time or an `until` not after `from` fails the fleet load. `radius` (meters, default 300) is how close a reporting vehicle must be to snap.

With no `game` block, the game is off and the tracker behaves as it does today. With `startsAt` set to `null` the game is off too, but the tracker already records position history, so that the first catches can be checked. Whether riders see the game is the separate `GAME_PUBLIC` switch (decision 11). The other numbers in [Checking a catch](#checking-a-catch) are settings with defaults, and can be set in the same block.

### New pieces of code

| Piece | Where | What it does |
| --- | --- | --- |
| Position history | `backend/lib/position-history.js` | Records each poll's Festibus positions in memory, and keeps hourly objects in step |
| Photo data | `backend/lib/photo-meta.js` | Reads a photo's location and time, and strips them from the stored copy |
| Catch check | `backend/lib/catch-check.js` | The rules in [Checking a catch](#checking-a-catch), as a pure function with unit tests |
| Storage | `backend/lib/storage/` | One small interface (get, put, put-if-absent, list by prefix, delete, read stream) with a bucket backend and a local-directory backend |
| Game store | `backend/lib/game-store.js` | Players, catches, pending choices, photos and the standings order, as objects |
| Standings | `backend/lib/standings.js` | Ranks riders and fixes the order within ties. A pure function with unit tests |
| Standings command | `backend/bin/standings.js` | Run by a person after entries close: writes the fixed order once and prints it |
| Game routes | `backend/routes/game.js` | The API above |
| Start screen and catch flow | `frontend/src/game/` | Start screen, catch button, photo step per phone, the tiebreak choice, result |
| Capture sheet and cards | `frontend/src/game/` | The caught marks in the vehicle list and the cards |
| Rules | `frontend/src/game/` | The rules and privacy page |

The catch check is the part most likely to be wrong, and it is easy to test without a phone: feed it a recorded vehicle track, a location and a time.

### Deployment changes

- A private Google Cloud Storage bucket (`jarvus-festibus-game`, in us-east4). It has no rule that deletes objects.
- A key for a service account that can read and write the bucket, as a secret mounted into the pod; `GAME_BUCKET` and `GOOGLE_APPLICATION_CREDENTIALS` in the pod's environment.
- `GAME_PUBLIC` in the pod's environment, off at first. Setting it and restarting launches the game for everyone.
- The pod stays at one replica: the position history is kept by one server, which rewrites whole hour objects.

## Privacy

- Playing collects a random token, a location and time for each catch, and the rider's photos. Nothing identifies a rider unless they choose to give an email address.
- Players confirm they are 18 or older before the game starts.
- The browser's location is only read after a photo that has no location of its own, to check that one catch. The game doesn't track riders in the background.
- Photos are not shown to other riders, and their embedded location data is removed from the stored copy. The tracker team has access to them and uses it to check winners.
- SEPTA may use a rider's photos only with that rider's permission, given by a tick box that is on by default and can be unticked at the start or later. Photos handed to SEPTA carry nothing that identifies the rider. Withdrawing stops future hand-overs; it cannot recall a photo SEPTA has already used, and the box's wording must say so.
- Email addresses are used only to reach winners, and later to restore a collection. The start screen says so.
- The tracker team deletes all game data, photos and email addresses included, by March 2, 2027 (60 days after the season ends). This purge is a manual step at the end of the season (emptying the bucket), unless a bucket rule is added later to do it.
- The rules and the privacy notice are one short page in the app, written by the tracker team.

## Phases

1. **Version 1.** Position history, display stamps and display positions, photo data, catch check, start screen with the age gate and the optional email, anonymous players, catch flow, the capture sheet in the vehicle list, simple cards, sharing, the rules and privacy page, and the standings command. Live before the buses enter service on December 21.
2. **Later.** The progress email and restore link, once a mail sender is chosen. Card frames, shine, badges and silhouettes. A reviewed public gallery. Per-vehicle catch counts ("caught 1,204 times").

## Open questions

For SEPTA:

1. Does SEPTA want riders' photos under the permission box, and what would it do with them? How should they be handed over?
2. Which address should the tracker team email winners from?

For us:

1. Which mail sender carries the restore link, and who pays for it?
