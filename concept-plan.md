# Health Futures concept mode: plan

Plan only. This commit adds this file and the screen images in `docs/concept/`. No app code changes.

11 December 2026 · based on `main` at `695536a` · extends [plan.md](plan.md) and [spec.md](spec.md)

## 1. What needs deciding

Health Futures cannot take real money. Cash stakes among friends would be unlicensed remote gambling in Singapore, and Stripe does not serve gambling with monetary prizes ([Gambling Regulatory Authority](https://www.gra.gov.sg/harm-minimisation/unlawful-remote-gambling-activities), [Stripe restricted businesses](https://stripe.com/legal/restricted-businesses)).

So the site becomes an honest concept. It shows the idea and the payment interaction, moves no money, and replaces bets with public votes of confidence.

Seven decisions need a yes, a change or a no from Kah How before any code is written. The build then follows section 5, one slice at a time, on this pull request.

## 2. Decisions

**D1. Votes replace stakes.** One public vote per person per challenge: Confident or Not convinced. No amount. Nothing is won or lost. A vote can be switched until the cutoff.

- Why: nobody can profit from a miss, so it stops being a bet. Voting is one step shorter than choosing an amount.
- Gives up: the pot figure, and any payment demo on the supporter side.
- Reverse if: a demo needs supporters to "pay". Then add a simulated pledge for Confident voters only, with no payout to the other side, as a later slice.

**D2. S$ appears once.** The challenger's amount on the line, S$500 to S$5,000 as today, always tagged as simulated.

- Why: it keeps the commitment visible without a ledger of guest balances.
- Gives up: guest balances and S$ receipts.

**D3. Payment screens are simulated inside the app.** A concept checkout replaces the Stripe test checkout. The Stripe route, helper and test key are removed. No card fields, no Stripe name or styling, no request to any payment processor.

- Why: "mocked" should mean the site contacts no payment company at all. Today `/api/stripe-demo` creates a real Stripe test session.
- Gives up: the real Stripe test-mode redirect.
- Reverse if: a reviewer must see a real Stripe test session. Then keep it behind the banner and accept that the site still calls Stripe.

**D4. One banner component, always on screen.** `ConceptBanner` renders a bar fixed to the top of every page and an inline tag wherever S$ is shown. It cannot be dismissed.

- Gives up: 34 px of a 390 px phone screen, 54 px at 320 px.

**D5. Sign-in stays guest-first and becomes reachable.** Supabase accounts as built: guest, then email and password, or Google when configured. The header links to it, it returns people to the page they came from, and `/account` becomes "Your goals".

**D6. Follow means calendar and Home Screen.** "Add to calendar" gives two dated events. "Add to Home Screen" installs the site and opens on Your goals. Push notifications are not in this plan.

- Why: both work on iPhone and Android without a notification service. On iPhone, web push only works after the site is installed ([WebKit](https://webkit.org/blog/13878/web-push-for-web-apps-on-ios-and-ipados/)).
- Gives up: reminders that arrive on their own.
- Reverse if: a live demo needs a phone to buzz. Then build web push next.

**D7. A doubt is about the goal, and it has a name on it.** The label is "Not convinced". Names show on both sides. No comments or free text.

- Why: shaming people about weight backfires (section 9). A named vote on a goal's odds is the mildest form of pressure that is still public.
- Reverse if: testers say the named list feels shaming. Then show Not convinced as a count only.

## 3. Screens, before and after

BEFORE is `main` built locally, at 390 px wide, with the same sample data the live home page showed on 11 December. AFTER is a mock-up: the same page with text and elements edited in the browser. It is not a build of new code. Limits are in section 11.

### 3.1 Home

![Home, before and after](docs/concept/01-home.png)

- The headline and intro drop "bet", "back or doubt" and "lose your physique, $ and rep". The first screen now says what the product is and gives one hard rule: weight goals faster than 1 kg a week are refused.
- "Total betting pot S$60" becomes "Confidence, 1 of 2". Counts are shown because a percentage of two votes misleads.
- The header loses "Simulated S$" because the bar carries it. "Account" becomes "Sign in". The footer loses "Stripe test checkout".
- The page description used in link previews changes to match. The share card already reads "Put your goal on the line. Simulated Singapore dollars" and stays.

### 3.2 Challenge

![Challenge, before and after](docs/concept/02-challenge.png)

- "Take a side by" becomes "Vote by". "Challenger's stake" becomes "On the line" with the Simulated S$ tag.
- "Back Alex" and "Doubt Alex" become "Confident" and "Not convinced". The lines under them say what will happen (your name shows) in place of pledge and profit.
- The two lists show names without amounts. The bar shows the share of votes.
- The share row gains "Add to calendar" and "Add to Home Screen".

### 3.3 Casting a vote

![Vote form, before and after](docs/concept/03-vote.png)

- The amount picker and the paragraph about reserving and returning S$ go.
- A first-time voter still gives a public alias and confirms they are 18 or older.
- The button says "Cast vote".

### 3.4 After voting

![Receipt, before and after](docs/concept/04-vote-recorded.png)

- "S$50 reserved, S$950 simulated balance" becomes "Vote recorded: Confident".
- Your side is marked. The other button becomes "Switch vote". Today the other side is disabled.

### 3.5 Make a promise

![New challenge form, before and after](docs/concept/05-new-form.png)

- Three labels and one helper line change: "Amount on the line (simulated S$)", "Voting closes (Singapore time)", and a helper that no longer mentions "Doubt payouts".
- Goal choice, limits, eligibility checks and the private charity nomination are unchanged.

### 3.6 Listing preview

![Listing preview, before and after](docs/concept/06-new-preview.png)

- "Open challenge" becomes "Continue to concept checkout".

### 3.7 Concept checkout (new)

![Concept checkout, two steps](docs/concept/07-concept-checkout.png)

- Step 1 shows what is being put on the line and a demo card that cannot be edited. Step 2 is the receipt.
- The button wraps the existing `open_market` or `open_indicator_market` call. "Payment" and opening the challenge stay one request, safe to retry as it is today.

### 3.8 Checkout demo page

![Stripe test checkout becomes Concept checkout](docs/concept/08-checkout-demo.png)

- `/checkout` shows the same component with a sample amount, so the payment step can be shown without opening a challenge. Each account can open only one.
- `/stripe-demo` redirects to `/checkout`.

### 3.9 Sign in

![Sign in, before and after](docs/concept/09-sign-in.png)

- One line says why to sign in. The last link returns to the page the person came from. Today it always goes to `/c/alex`.
- "Continue with Google" already exists in code and shows only when `NEXT_PUBLIC_ENABLE_GOOGLE_AUTH` is `true`. It is off in the local build. Whether it is on in production is not known.

### 3.10 Saving a guest account

![Save account, before and after](docs/concept/10-save-account.png)

- "Save your bets" becomes "Save your votes".

### 3.11 Your goals and the install sheet (new)

![Your goals and iPhone install sheet](docs/concept/11-your-goals-install.png)

- Your goals is what a signed-in person sees at `/account`, and where the Home Screen app opens. It lists your challenge, with Copy link and Withdraw, and the challenges you voted on.
- On Android Chrome, "Add to Home Screen" opens the browser's own install prompt. iPhone has no such prompt, so the sheet gives the three taps.
- The guest warning is there because an iPhone Home Screen app keeps its data apart from Safari ([OneSignal's iOS notes](https://documentation.onesignal.com/docs/en/web-push-for-ios)). A guest who installs would start signed out.

### 3.12 Banner

![Banner while scrolling and at 320 px](docs/concept/12-banner.png)

- The bar is one line at 390 px and two lines at 320 px. Nothing overflows sideways at 320 px.
- At 320 px "Not convinced" wraps inside its button and the two buttons end up different heights. Slice 2 makes them equal.

## 4. Component and rules

### ConceptBanner

- One server component, `app/concept-banner.tsx`, no state. `<ConceptBanner />` is the bar. `<ConceptBanner inline>…</ConceptBanner>` is the tag plus one sentence.
- The bar is an `<aside aria-label="Concept notice">`, first in `<body>` after the skip link, `position: sticky; top: 0`. Text: "Concept only" and "No real transactions. S$ is simulated."
- It cannot be dismissed or focused, and it is not a live region. A screen reader meets it once, in reading order.
- Colours come from existing tokens. Paper on ink is 15.9:1. The tag is ink on pink at 5.2:1, because white on pink is 3.15:1 and fails.
- It replaces the header's "Simulated S$", the footer's "No payments or cash value" and all five uses of `simulatedMoneyNotice`. The constant is deleted.
- If the taste skill's checker reads the bar as a sample label, waive it in `.taste-skill/waivers.json` with this plan as the reason.

### Concept checkout rules

Each rule becomes a test or a search over the build.

1. No `<input>` in the checkout. No card number, expiry or security code field anywhere on the site.
2. No Stripe name, logo, colours or "Powered by" mark, and no Stripe test card number.
3. No Payment Request, Apple Pay or Google Pay button.
4. No network request except the existing Supabase call that opens the challenge. `/checkout` makes none.
5. Every state carries the Simulated S$ tag. The success state says "Simulated payment recorded" and "No money moved".
6. The reference shown is for display, derived from the challenge. It is not a payment ID.

### Data changes

One new migration. No table is dropped and no row in `positions` is edited, and no balance changes. It does rewrite the public lists on `rooms`.

```
health_private.votes     slug, actor, alias, side ('back' | 'doubt'), voted_at; primary key (slug, actor)
public.cast_vote(p_slug, p_side, p_alias, p_is_adult)   one row per person; a switch updates it
public.my_goals()        the caller's challenge and the challenges they voted on
```

- `side` keeps `back` and `doubt`, so types, CSS classes and tests keep their names. Only labels change.
- `cast_vote` requires a signed-in caller (guests count), an alias of 1 to 24 characters and the 18+ confirmation on a first vote, an open room before its cutoff on the server clock, and that the caller is not the owner. It locks the room row and rewrites the two name lists, the latest five activity lines, the participant count and the revision in the same transaction. Voting the same side twice changes nothing.
- A first vote creates the caller's row in `wallets` and stores the alias there, as `place_bet` does today. A person keeps one alias.
- Counts are the lengths of the two public lists, so `rooms` gains no column. Shortcut: the whole list ships with every update, so add count columns when a room passes a few hundred voters.
- Backfill: one vote per person per room from `positions`. Alex's room becomes 1 Confident (Tim) and 1 Not convinced (ss).
- The migration then rebuilds `backers`, `doubters` and `activity` for every room from `votes`, with aliases and sides only. A room nobody votes on again must not keep amounts in its public row.
- `get_my_position` changes one thing: `side` is read from `votes`. The alias still comes from `wallets` and the owner flag from `ownership`. An owner has no vote, so the owner flag cannot come from `votes`.
- `place_bet` keeps its grant for now, and its body is replaced by one line that raises "This page is out of date. Reload to vote." It writes nothing. `positions` and `wallets` stay as history. Tests that call it move to `cast_vote`.
- `back_total` and `doubt_total` stay on `rooms` as recorded history and are no longer shown.
- `open_market` and `open_indicator_market` are unchanged.
- Known limit: one person can vote again from a second guest session. Votes carry no value, so this only skews a tally. A CAPTCHA on guest sign-in is the upgrade if it is abused.

### Rollout order for the votes slice

The client and the database cannot change at the same instant, so the order is fixed.

1. Deploy the new client first. It reads names from the two lists and ignores amounts, so it renders the public row before and after the migration. Until `cast_vote` exists, the vote buttons say voting is being updated.
2. Kah How applies the migration.
3. A tab still running the old client gets the reload message when it tries to stake, because that client prints the server's message. Its lists can show a broken amount until it reloads.
4. A later cleanup migration revokes `place_bet` and drops `back_total` and `doubt_total`, once no old client is in use.

## 5. Slices and checks

Working rules for every slice: ponytail (the smallest complete change, and a line on what was skipped), the taste skill's copy check and browser gate on the built pages, and a look at Mobbin or a comparable product before any new interaction.

| Slice | Change | Proof before moving on |
| --- | --- | --- |
| 1 · Banner, no Stripe | `ConceptBanner` in the layout. Delete `app/api/stripe-demo/route.ts`, `app/stripe-demo/stripe.ts` and the env line. The concept checkout component, shown at `/checkout`; `/stripe-demo` redirects there. Home and metadata copy. | A search of `app/` for "stripe" finds only the redirect. The hosts found in the build output do not include `api.stripe.com` or `checkout.stripe.com`. The six rules in section 4 hold on `/checkout`. The bar shows at 320, 390 and 1440 px and stays while scrolling. The skip link is still the first Tab stop. |
| 2 · Votes | `room.tsx` and `market.ts` first, then the migration and SQL tests, in the rollout order in section 4. | Tests: one vote per person; a switch moves one count; the owner is refused a vote and still sees Withdraw; a vote at or after cutoff is refused; the public lists hold aliases and sides only, in rooms with and without a new vote; no account ID appears in the public row; `place_bet` refuses with the reload message and writes nothing. Before the migration, the new client renders the old row and says voting is being updated. Two phones and a signed-out screen agree. "128 of 240" does not wrap at 320 px. |
| 3 · Checkout in the flow | The same component as the final step of `/new`. | The six rules in section 4 hold on `/new`. A double tap opens one challenge. The receipt appears only after the server confirms the challenge opened. |
| 4 · Sign-in, Your goals | Header link by sign-in state, a validated `next` path, `my_goals`, `/account`. | A guest votes, saves with email, signs in on a second browser and sees the same vote and challenge. `next=//example.org` and `next=https://example.org` fall back to `/`. A second account sees none of the first account's goals. |
| 5 · Install, calendar | `app/manifest.ts`, PNG icons, the install button and iPhone sheet, `/c/[slug]/calendar.ics`. | Android Chrome offers install. iPhone Safari adds it and it opens at Your goals. The calendar file opens in Apple Calendar and Google Calendar with both events at the right Singapore time. An alias with a comma, semicolon or line break is escaped. |

Local, preview and production are separate claims. Each slice reports which of them it was checked on.

## 6. Owner actions

Production settings stay with Kah How.

1. Confirm `20261210151000_indicator_limits.sql` from pull request 1 is applied to the Supabase project. Without it, previews of non-weight goals fail.
2. Apply the votes migration after the new client is live, following the rollout order in section 4. The exact command comes with that slice.
3. After slice 1 is live, delete `STRIPE_TEST_SECRET_KEY` from Vercel (Production and Preview) and roll the key in Stripe.
4. Supabase Auth: anonymous sign-ins on; manual linking on, which Supabase requires to turn a guest into a saved account ([Supabase](https://supabase.com/docs/guides/auth/auth-anonymous/convert)); Site URL and redirect list include `https://healthyfutures.vercel.app/account`; a verified sender for confirmation and reset emails; the Google provider if wanted, then `NEXT_PUBLIC_ENABLE_GOOGLE_AUTH=true` on Vercel.
5. Approve 192, 512 and 180 px PNG icons rendered from `public/health-futures-icon.svg`.

## 7. Defects found on `main` while capturing

1. On `/c/[slug]` at 390 px and below, "Betting for", "Betting against" and "Latest activity" render at 27 px, the size of the page title. A rule for `.room h2` inside the 390 px media query overrides their 18 px and 14 px sizes. Home is not affected because it uses `h3`. Visible in 3.3 and 3.4.
2. A three-digit pot breaks mid-number at 390 px: "S$11" then "0". Visible in 3.4.
3. `/account` sends "Return to challenge" and "Continue as guest" to `/c/alex` whatever page the person came from.
4. Every room is labelled "Illustrative challenge", including ones people create.

Slices 2 and 4 fix the first three. The fourth is true in concept mode and stays.

## 8. Pattern references

- Poll results with counts and a way to change your vote: [GroupMe poll results](https://mobbin.com/explore/screens/d3b83fc6-a60f-43e6-b54b-0cdc3f09c22c). Used for the lists, counts and "Switch vote".
- The closing time shown beside the options: [GroupMe poll voting](https://mobbin.com/explore/screens/eb58a782-29c0-4bc9-8255-4630952d79e2). Used for "Vote by".
- Asking for notifications after an action, with a plain way to decline: [Airbnb notification prompt](https://mobbin.com/explore/screens/e8fe8a57-a66e-41eb-a188-75c0a0c4424d). Used for where the follow and install actions sit.
- stickK separates the person who verifies a result (a referee) from people who cheer (supporters), and makes money optional ([stickK glossary](https://stickk.zendesk.com/hc/en-us/articles/206829887-Glossary-of-Terms)). Voters here are supporters. A referee is the next idea to test.
- Manifold runs prediction markets on play money that cannot be cashed out ([Wikipedia](https://en.wikipedia.org/wiki/Manifold_(prediction_market))). A precedent for numbers that are visible and worthless.
- Stripe's own test environments are labelled and move no real money ([Stripe testing](https://docs.stripe.com/testing-use-cases)). The convention of a standing environment label is borrowed. Its look is not.
- Already in [plan.md](plan.md): Stadium Live question, Pick Percentages and Kickstarter pledge.

Mobbin was read through its public screen pages, without a login. No good example of a test-mode banner turned up there.

## 9. Evidence, and what it does not show

1. Supporters help a little and a friend who verifies helps more. In 75,828 stickK contracts, 93% had no supporter. Having one had a small positive link with success in ongoing contracts and none in one-off contracts. Among contracts without money, success averaged 25.2% with a friend as referee and 9.46% with self-report ([Lee et al., CHI 2021](https://ic.kaist.ac.kr/files/papers/lee2021sticky.pdf)). The study is observational and success is self-reported. Public votes are a reasonable bet. They are not a proven lever.
2. Shaming about weight backfires. Weight stigma is linked to weight gain, avoiding exercise and worse health ([Tomiyama et al., 2018](https://pmc.ncbi.nlm.nih.gov/articles/PMC6092785), [Brown, Flint and Batterham, 2022](https://pmc.ncbi.nlm.nih.gov/articles/PMC9046114)). That is the reason for D7.
3. Nothing here shows whether a named "Not convinced" vote motivates or shames. D7 is an assumption to test with a handful of real users before the wording is settled.

## 10. Left out on purpose

- Reporting the result on the goal date. It is the payoff of the whole idea and was already deferred in [plan.md](plan.md). It should be the next plan.
- Push notifications, email reminders, a service worker and offline use.
- Comments, reasons for a vote, progress check-ins, a referee role, simulated pledges from supporters.
- A Home Screen icon per challenge. The installed app opens on Your goals.
- Renaming "challenge" across the product, and redrawing the share images.

## 11. Not verified

- Live screens. The workspace that made these images cannot reach `healthyfutures.vercel.app`. The live pages were read as text only, and the signed-in state of the live `/account` was not seen.
- Any device behaviour: install on Android or iPhone, and the calendar file. These are checks in slice 5.
- Supabase and Vercel settings.
- The taste skill used is the public version 2.5.1 from `Leonxlnx/taste-skill`. The copy installed on Kah How's Mac could not be reached. Its copy check passed the proposed home page with no failures or warnings. Its browser gate was not run because there is no built page yet.
- Legal review. The sources in section 1 explain why real money is off. Whether a simulated-only site needs more notice than the banner has not been put to a lawyer.
