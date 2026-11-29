# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Mississauga residents, mostly on their phones, in two groups of equal weight:

- **Adults finding a drop-in to go to soon:** what pickleball, swim, skate or sport session they can get to today or tomorrow, where, and whether there are spots left.
- **Parents planning for their kids:** swim lessons, camps, sports and arts to register for this season, and what's on at the libraries (storytimes, LEGO, crafts).

Older adults use these programs a lot too, which is part of why accessibility is a firm requirement.

## Product Purpose

The City's ActiveMississauga site (ActiveNet) makes drop-ins and programs hard to browse, especially on a phone. Mississauga Drop-In reads the same public schedule data and shows it clearly: when, where, who it's for, and how many spots are left, with a straight path to enroll on the City's site. Success is someone finding something they can go to, or register for, in a few taps, and getting there.

## Positioning

An unofficial, free, phone-first view of the City's own data: three lists (Drop-in, Registered, Library) where ActiveMississauga has separate calendars and searches, live spot counts on every enrollable session, and a free public JSON API so others can build on the same data. It never handles registration or payment; it sends people to the City for that.

## Operating Context

- Used on the go: checking what's on before heading out, often at short notice ("today", "tomorrow").
- Results are shared by link (Share on each card and details page), and a shared link opens the full details page.
- Registration, payment and accounts all happen on ActiveMississauga; this site links out (Enroll now, View on ActiveMississauga, Remind me before registration opens).
- Data comes from the City's public ActiveNet JSON endpoints, cached and throttled on the server. The schedule refreshes daily at 7 AM Toronto time; spots every 60 seconds.

## Capabilities and Constraints

- **Lists:** Drop-in (`/`, drop-in and online-enrollable sessions in one list grouped by day), Registered (`/registered`, season programs searched live), Library (`/library`). A Drop-in | Registered | Library toggle in the header switches between them.
- **Filters:** search as you type, activity chips, centre(s), type, day, time of day, age; on Registered also season, days of the week and open spots. Filters live in the URL.
- **Per result:** time and centre first, who it's for (ages), spots left, Enroll now or when registration opens, Share, add to calendar, directions and the centre's phone in the details.
- **Public JSON API** at `/api/*`, documented in `docs/api.md`.
- **Constraints:**
  - **Unofficial, not City-branded.** Never imitate the City of Mississauga's look, logo or branding; always say the site is unofficial and link back to ActiveMississauga.
  - **Time and centre first** on every result.
  - **Phone-first, and it works without JavaScript** except live spot counts (and the phone filter sheet). The phone layout is the main design; desktop is the enhancement.
  - **Gentle on the City's servers.** Caching and throttling stay strict; a feature that adds load on the City's API needs a good reason. Hosting is on Vercel within plan limits (see `docs/PLAN.md`, Hosting limits).
- **Terminology:** "drop-in", "registered program", "library program", "centre" (Canadian spelling), "spots left", "Enroll now". The City's brand is "ActiveMississauga".
- **Spec:** `docs/PLAN.md` is the living spec and is updated with every change.

## Brand Commitments

- **Name:** "Mississauga Drop-In"; repo `mississauga-drop-in`; site mississaugadropin.com.
- **Logo:** drawn for this site, `src/app/icon.svg` (a map pin with a Mississauga skyline). Not City artwork.
- **Voice:** plain, short, friendly English that says what will happen ("Find your next drop-in", "12 spots left", "Opens Nov 24, 7 AM"). Honest about limits: schedules can change, check with the City before you go.
- **Unofficial disclaimer** stays visible in the README and on the site.

## Evidence on Hand

- Live site and real schedule data from the City; recorded fixtures in `tests/` and an e2e mock in `e2e/mock-activenet.mjs`.
- A "Buy me a coffee" link (buymeacoffee.com/shivam183) supports the project.
- No testimonials, user counts, press or partnerships. Don't invent any.

## Product Principles

1. **Answer "when, where, can I get in?" first.** Everything else is secondary on a result.
2. **Send people to the City for anything official.** Registration, payment and final details belong to ActiveMississauga; this site gets people there faster.
3. **The phone is the product.** Design for a phone in one hand, then widen for desktop.
4. **Cheap to run, light on the City.** Prefer cached, shared data over per-visit calls.
5. **Open by default.** Code and data API are public and free.

## Accessibility & Inclusion

WCAG 2.2 AA. Already in place and to keep: 44px tap targets, full keyboard use (including popups and the filter sheet), reduced-motion support, light and dark themes with readable contrast, emoji icons hidden from screen readers when a label is beside them.
