# Gentian Hysenaj Real Estate website

A fast static site, hosted on Netlify (no build step).

| Page | Path | What it does |
| --- | --- | --- |
| Home | `/` | The walk-through tour with panels (intro, how I sell, buying, numbers), then: areas, recently sold, home prep before/after slider, selling plan (busy vs slower market), net proceeds calculator, four steps to sold, reviews, journal, contact form |
| Journal | `/journal/<article>/` | Three short guides for buyers and sellers |
| Home search | `/search/` | A listing-alert request: visitors say what they want (areas, home type, budget, bedrooms, moving timeline) and leave their name, email and optional phone. Requests land in the client book. Replace it with a real IDX search when an MLS®/IDX feed is connected |
| Area pages | `/oakville/`, `/milton/`, `/brampton/`, `/caledon/`, `/mississauga/`, `/vaughan/` | Prices, schools, commuting, taxes and Gentian's own deals there. Numbers are in `tools/site/areas.json`, words in `tools/site/areas/*.md`; update both monthly, then run the build |
| About | `/about/` | Who Gentian is, for people who search the name |
| Sold map | `/sold/` | The full, interactive sold map: zoom, drag, filter and tap a light for details |
| Privacy | `/privacy/` | Draft privacy notice, to be reviewed with the brokerage |
| Client book | `/crm/` | Your private CRM behind your PIN: today's follow-ups, pipeline, deal desk with paperwork checklists and take-home commission, Meta leads, contacts and referral partners. Website sign-ups land in it automatically |
| Presentations | `/presentations/` | PIN-protected listing (24 slides) and buyer (23 slides) presentations: full-screen presenter with speaker notes, a slide overview, live calculators and slides the client taps |

## Listings and sales on the home page
- **Current listings:** edit `tools/site/listings.json`, then run `node tools/site/build.mjs`. Change `status` to `Sold conditional` when an offer is accepted, or `Sold` to take the home off the page. Update `checked` each time.
- **Sold map:** homes are in `assets/sold-homes.js`, used by the home page (ten highest prices) and `/sold/` (all of them). Neighbourhoods only, no addresses or dates. A sold price needs the written consent of the buyer and the seller.

## Leads
The contact form and the home-search sign-up use **Netlify Forms**. Submissions show in the Netlify dashboard under *Forms*, and you can turn on email notifications there.

## Placeholders to replace
- Stats, recent sales and client reviews in `index.html` (search for `PLACEHOLDER`). The review cards are hidden until real ones are added: remove `hidden` from `#rev-track` and `.arrows`.
- Done: brokerage (Royal LePage Pinnacle Real Estate, Brokerage), headshot (`assets/img/gentian-avatar.webp`, `gentian-portrait.webp`), phone, email, Instagram, WhatsApp click-to-chat (`wa.me` link with a ready-made first message) and the Google reviews link.
- Home prep slider photos: `assets/img/prep-before.webp` and `prep-after.webp` (a sample until real before/after photos are in)
- Presentation stats: add numbers to the "About me" slides once they're ready (`ABOUT_TABS` in `assets/presentations.js`)

## Client book (CRM)
`/crm/` is a private CRM. Open it with your PIN (checked on the server; 8 wrong tries locks it for 15 minutes; it asks for the PIN on every visit and reload, and locks itself after an hour without use).
- **Tabs:** Today (one list of everyone to contact, most important first, then clients with nothing booked, deals with deadlines and folded extras), Pipeline (drag clients between stages), Deal desk (each property with status, prices, dates, other agent, lawyer, a buyer or seller paperwork checklist you can add to, and updates), Meta leads, Contacts (search, filters, import a CSV, download a CSV from the ⋯ menu).
- **Data:** one JSON document in Netlify Blobs (store `crm`, key `db`), read and saved only through `netlify/functions/crm.mjs` at `/api/crm/*`. Every change saves a moment later; the header shows Saved.
- **Leads in:** `netlify/functions/submission-created.mjs` runs after every Netlify Forms submission (`home-search-signup`, `contact`) and drops the lead in `inbox/`; the app adds it as a New lead (or a note on an existing contact with the same email or phone). Netlify Forms must stay enabled.
- **Facebook and Instagram lead forms:** connected straight to Meta, no Make.com or Zapier (setup steps in ⋯ > Connections, code in `netlify/functions/crm-meta.mjs`). The key pasted there is a user token for the Meta app "Gentian Hysenaj CRM", swapped for a lasting one with the app secret and renewed about every 90 days (the app warns 10 days before); it's kept in the `crm` store under `meta/conn`, is never sent back to the browser, and isn't in the daily copies. Every form on the page is read, so it doesn't matter which copy of a form an ad uses. New leads are picked up on the 5-minute `hook/alerts` call, or when the app is opened if that call has stopped. With the app secret saved and the Meta app published, Meta also calls `/api/crm/meta-webhook` (signature checked) and leads arrive in seconds. Each lead is added once (`meta/seen/`), keeps its ad, ad set, campaign and form names, and leaves out questions they skipped. Leads over a day old come in without alerts or an automatic reply. If Meta stops accepting the key, the phone gets one alert and Today and Ad leads show a warning.
- **Ad leads from anything else:** `POST /api/crm/lead` with header `x-crm-key: <CRM_LEAD_KEY>` and JSON like `{"full_name","email","phone_number","ad_name","campaign_name","answers":{...}}` adds a lead.
- **Phone code at sign-in (optional):** turn it on in ⋯ > Security and backups. Signing in then needs the PIN and a 6-digit code from an authenticator app (TOTP, 30-second codes). Ten one-time recovery codes are shown once when it is turned on. If the phone and the recovery codes are both lost, delete the key `auth/totp` in the `crm` Blobs store from the Netlify dashboard, and the PIN alone works again.
- **Daily backups:** each day the book is saved, a copy goes to `backups/YYYY-MM-DD` in the same store and copies older than 60 days are deleted. ⋯ > Security and backups lists them, downloads one as JSON, or restores one (the book as it was is kept first as `backups/<day>-before-restore-<time>`).
- **Customize:** ⋯ > Customize lists and stages changes the pipeline stages between Contacted and Closed, lead status follow-up days, follow-up plans, lead sources, partner types, deal steps for new deals and the brokerage split and fee used for take-home commission. Saved in the book under `settings.lists` and `settings.comm`; Reset brings back the defaults. Deal statuses (Listing, Offer in, Conditional, Firm, Closed) stay fixed because the deal desk works from them.
- **Real estate records:** agreements with signed and end dates and the RECO Information Guide date; email consent (CASL: a request allows 6 months, a deal 2 years, a yes until they unsubscribe); pre-approval amount, end date and lender; mortgage term end date for past clients (reminder 6 months before); referral partners in the Partners tab. Agreement, pre-approval and mortgage-term dates also show on Today and in the daily summary email.
- **Settings (Netlify environment variables):** `CRM_PIN_HASH` (PBKDF2 hash of the PIN, never the PIN itself), `CRM_SECRET` (signs sign-in passes), `CRM_LEAD_KEY`. To change the PIN, make a new hash (`pbkdf2$210000$<salt hex>$<sha256 hash hex>`), replace `CRM_PIN_HASH` and redeploy.
- **Gmail check:** a Google Apps Script in Gentian's own Google account (copy it from ⋯ > Connections) runs at about 8 AM and 2 PM Toronto time. It asks `GET /api/crm/hook/deals` for open deals, searches Gmail for each street address, MLS number and client email since the last run, and posts sender, subject and first lines to `POST /api/crm/hook/email`. The app files each one under the deal's updates.
- **Phone numbers:** always saved as `(416) 555 - 0123` (`assets/crm-phone.js`): as you type, in notes and agent or lawyer boxes when you leave the box, and for leads and imports. Numbers from other countries are left alone.
- **Partners:** referral totals are the clients linked to the partner plus any added by hand (`moreBy`, `moreTo`).
- **Saving:** each save names the book's revision (`rev`). If another device saved in between, the app combines both sets of changes (`assets/crm-merge.js`) and saves again; when the same field changed on both, the device saving last keeps its version. Each revision can be claimed once (`revs/<n>`), so two saves at the same moment can't both win.
- **New leads (⋯ > New leads):** website, Meta and Google leads all become contacts, joined to an existing one with the same email or phone, with the buyer or seller plan started. The automatic reply is off until it's turned on there; the Apps Script sends it from Gmail (needs the current script: `x-script: 3`), once per person in 7 days and at most 25 a day. Wording and rules: `netlify/functions/crm-auto.mjs`.
- **Phone alerts:** web push to phones that turned them on (iPhone: add `/crm/` to the Home Screen first). Keys are made on first use and kept in the store under `push/`.
- **Today's list:** deal deadlines due today or tomorrow, then new leads from the last 3 days nobody has tried, likely buyers and Hot leads, late follow-ups, today's follow-ups and older untried leads (`todayList()`). A likely buyer with a follow-up booked in the next 7 days waits until then. "No next step" lists clients with no follow-up date, except past clients, Bad info and Do not contact.
- **Marking done:** ticking someone asks how it went and when's next; a text or email step of a plan is logged and moves the plan on by itself. Nothing is logged until the question is answered.
- **iPhone widget:** "Client Follow-ups" reads the morning summary and new-lead emails, so keep their subjects, headings and layout (`buildSummary()` in `crm-lib.mjs`, the script in ⋯ > Connections) or update the widget with them.
- **Calls:** tapping Call asks how it went. Only a conversation counts as reached; no answer or a message books the next try, and 6 tries park the lead as No answer.
- **Testing:** `node --test tools/crm/test.mjs tools/crm/test-meta.mjs` (the second one uses a pretend Meta); `node tools/crm/server.mjs` runs it locally with an empty book; `node tools/crm/preview.mjs out.html` builds the made-up-clients preview. After changing any layout, run `node tools/crm/overlap.mjs` (needs Playwright): it opens every screen with very long names, one-word names and big numbers, at phone to computer widths, and lists anything that overlaps, spills out of its box or makes the page slide sideways.

## Presentations
`/presentations/` opens a picker with two decks. Everything lives in `assets/presentations.js` and `assets/presentations.css`.
- **Words:** each deck is a list in `DECKS`; each slide is made by one of the templates in `T` (cards, statement, calculators, offers, timeline, reviews and so on). Every slide has speaker notes (`notes`).
- **Presenting:** → / Space / Page Down or a clicker = next, ← = back, F = full screen, O = all slides, N = notes, Esc = close. Swipe on a tablet. Items appear one at a time; on a phone, turn it sideways.
- **Client answers:** the name typed on the title slide, the priorities they tap (shown again on the recap slide) and their must-haves stay in that browser tab only (`sessionStorage`). "Clear answers for a new client" on the picker wipes them.
- **Calculators** use Ontario rules for 2026: land transfer tax with the Toronto rates from April 1, 2026, first-time buyer refunds ($4,000 Ontario, $4,475 Toronto), mortgage insurance (4.00 / 3.10 / 2.80%, +0.20% for 30 years), 8% sales tax on the premium, minimum down payments, semi-annual compounding, and 13% HST on commission.
- **PIN:** `PIN_HASH` in `assets/presentations.js` (SHA-256 of the PIN). It keeps visitors out, but it is not bank-grade security, so keep confidential client details out of the slides.

## Home page scripts
`assets/home.js` runs the before/after slider, the selling-plan tabs, the net proceeds calculator (Ontario HST of 13% on commission) and the reviews carousel. Links with `data-reason` pre-pick the matching option on the contact form.

## Home page scroll tour
`assets/journey.js` drives the home page: one continuous camera move through one house, from the front in full sun, through the front door into the foyer and the open-concept living space, out the back glass doors to the backyard at sunset as the lights come on.
- Now: eight AI-generated photos of one house (made in Canva) in `assets/tour/01-front.webp` ... `08-backyard.webp` (`TOUR.shots`). The front door and the back doors open in place as you scroll.
- Each photo comes in three files, all made from 8K AI upscales of the original 1920 px images (`tools/upscale/esrgan_upscale.py` with no width, then `tools/upscale/make_tour_images.py`):
  - `name.webp` (1920 px) loads first for everyone.
  - `name@2x.webp` (3840 px) is added on large and retina screens.
  - `name@hd.webp` is the middle half of the photo, full height, at 6144 px across the whole photo. Phones and tall screens only ever see that strip, and desktops see it when the camera pushes in, so it is drawn whenever it covers the whole screen. This is what keeps phones sharp.
  - Sharper files are fetched only as the camera gets near each room, and decoded only for the rooms around it. The tour is drawn on a canvas straight from these files.
- The view through the open front door is the foyer photo itself, set in with `tools/compose-doorway.py` (`make_tour_images.py` does this for you), so walking through the door lines up exactly. Re-run it if you replace `03` or `04`.
- Later: a walk-through video. Cut it into frames with `tools/make-tour-frames.sh` and set `TOUR.frames.count` for a fully seamless, preloaded tour.

## Logo
GH monogram. Files in `assets/brand/` (`logo.svg` for the header, `logo-full.svg` with "Real estate", dark versions, app icons) and `/favicon.svg`. All are drawn by `tools/logo/build_logo.py` from the Inter typeface; it also draws the other GH options (house, doorway, solid).
