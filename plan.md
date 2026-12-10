# Healthy Futures implementation plan

Spec Kit · 10 December 2026 · [Feature spec](spec.md)

## Summary

Use one Next.js App Router app with TypeScript and Tailwind, and deploy on Vercel. Supabase is confirmed for Auth, Postgres and Realtime. Use the same room for the pinned root and the shareable market URL. Guests can participate asynchronously until the fixed cutoff and read the room afterward. Put the signed-out experience first. Use synthetic fixtures in the public repository and discard raw demo measurements after validation.

## Working slices

| Slice | Proof before moving on |
| --- | --- |
| 0 · Start the project | Start from GitHub `main` and preserve its existing README and licence. Deploy the shell with real Supabase and one guest wallet per identity. Set the page title, description, icon and social preview. |
| 1 · Open one timed room | Write the eligibility fixture checks first. Complete private assessment, optional private charity nomination, fictional stake, public preview and consent. Reserve the deposit once, set the fixed cutoff and pin the labelled illustrative room. Activity starts empty. |
| 2 · Take both sides live | Finish Back and Doubt, confirmation and receipts, the real guest activity feed, reconnect, closure and void/refunds. Verify on two phones and a signed-out projector. Use the same shared link before and after cutoff. Submit only after the signed-out URL and metadata are ready. |
| 3 · Ring the bell | After the two-phone proof, add a separate 90-second room with a capped soft close if time permits. Rehearse on a second host account. |

Make and push a focused commit as each working change lands. Deploy working slices to the project URL and verify the signed-out experience after each deploy.

## Technical decisions

- **Goal assessment.** Keep one pure assessment in Postgres using `numeric` for exact comparisons. The private form can request the same verdict used inside the listing transaction. Compare before display rounding, validate all four attestations on the listing request and discard raw measurement inputs after validation for the illustrative event flow. Keep these inputs out of request logging, public payloads and fixtures that go to GitHub. A browser RPC must be unable to bypass the same server checks.
- **Wallets and ledger.** Supabase anonymous Auth starts on first participation. Derive the actor from Auth and initialise a wallet once. Put private profiles, wallet balances, ownership and positions behind row-level security. Grant clients no direct balance, position or state writes. Scope callable functions to the appropriate roles and pin their search path. Pre-auth two test phones to account for shared-IP signup limits. [Supabase anonymous sign-ins](https://supabase.com/docs/guides/auth/auth-anonymous) · [Supabase database functions](https://supabase.com/docs/guides/database/functions)
- **Write contract.** `open_market` requires opening < fixed participation cutoff < goal deadline and is idempotent for a replay of the same listing. `place_bet` locks the market row, checks for an existing actor-and-intent receipt first, and compares the submitted side and amount on retries. For a new position, acquire the wallet lock and recheck server time before accepting. Debit, insert, apply a bell extension, and increase the public revision in one transaction. `lock_if_due` and void use the same market lock. Void marks a terminal state and credits each reservation once in the same transaction.
- **Read contract.** Store one safe public room snapshot with status, dates, totals, distinct account count, latest five activity rows and revision. Update it in the transaction that changes the private ledger. The same snapshot supports both signed-out routes via Supabase Realtime. Fetch authoritative state on reconnect and drop older revisions. Room time uses server timestamps. Keep the locked snapshot readable at the same URL with no actions for new positions. Publish only the safe projection. [Supabase Postgres Changes](https://supabase.com/docs/guides/realtime/postgres-changes)
- **Settlement.** Keep conservation arithmetic in a pure function and test the zero-doubter and rounding-remainder cases. Accept one optional private charity nomination during host setup and exclude it from public room data. On a simulated miss, apply the unspent challenger deposit, including rounding residue, to that nominated counter or the generic counter when blank. Success and void allocate nothing. Keep actual success and miss posting deferred. Implement the one-time void and refund path for the live demo.

## Visual direction

The final look depends on the screen choice. The health-focused concepts take cues from shareable activity art, warm achievement illustrations and a clear path to the goal. [Any Distance share activity](https://mobbin.com/explore/screens/5677b6b8-35de-419d-9f00-637cb6341653) · [Headspace achievements](https://mobbin.com/explore/screens/e822a459-b5ee-479a-8ddc-4afe77921de8) · [Gentler Streak product screens](https://gentlerstories.com/gentlerstreak)

## Interaction references

- Keep the two choices clear and label chip share separately from participant count. [Stadium Live question](https://mobbin.com/explore/screens/959fc917-12d1-4974-836d-9a9ad57cdcad) · [Pick Percentages](https://mobbin.com/explore/screens/25ab366f-9d7a-4451-a437-f551e8d872e3)
- Confirm the exact chip amount and terms before showing the server receipt. [Kickstarter pledge](https://mobbin.com/explore/screens/c92196f6-5fbc-4f66-971b-c1aa4e6c8a55)
- Label goal input units and show actual public fields before consent. [Any Distance goal settings](https://mobbin.com/explore/screens/fdfcbf5f-ffcd-4856-beac-df802fe0db10) · [ChatGPT sharing preview](https://mobbin.com/explore/flows/c10d00f2-0cf7-44e1-b6c0-cb5826f8e227)
- Keep one link for the room and confirm when it is copied. [Chipotle group order link](https://mobbin.com/explore/flows/e7ef68fe-cb9a-416e-b9cd-111fffe224ff)

## Social sharing

- Use the [1200 × 630 share card](public/share/healthy-futures-og.png) for Open Graph and X large-image metadata on the landing page and public room. Resolve the image URL against the deployed origin so signed-out crawlers can fetch it. Verify both routes return the metadata and image without authentication.
- Set the image alt text to “Healthy Futures. Bet on your own health with friends. Hit your goal to win longevity and cash. Miss it and your salary goes to charities you hate. Product concept. The demo uses play chips.”
- Attach the [looping GIF](public/share/healthy-futures-story.gif) directly to social posts. It shows an example health goal, a salary stake, friends picking Back or Doubt, and both outcomes. The opening frame carries the full pitch if the GIF displays as a still.

## Landing first screen

- Lead with “Bet on your own health with friends.” Keep the rest of the pitch together under “Product concept” with “Win longevity and cash” and “Lose your salary to charities you hate.” Put “Demo uses play chips” beside that copy and the room actions.
- On the pinned root and shared room link, show the labelled example goal, Singapore-time cutoff and Back and Doubt on the first phone screen while the market is open. Explain what each side risks before confirmation. After cutoff, show the locked room at the same URLs.
- Check the signed-out first screen at 390 px and check for overflow at 320 px. In five seconds, a first-time visitor should be able to explain the goal and the two choices. Verify both actions from the shared link through to the play-chip receipt.

## Verification before submission

1. Run the arithmetic fixtures and check the rounding boundary, both-reasons case, 10-week date, capped profit, zero-doubter result and conservation. Check that both blank and nominated charity cases allocate only the simulated miss remainder. Verify the nominated name stays private and that success and void allocate nothing.
2. Use two guest sessions to test different sides, failed rereads of private data, repeated intents after the deadline, changed payload rejection and single refund on repeat void. Disconnect and reconnect one phone. Check the authoritative split, aliases and account count against the projector. Open the share link before the fixed cutoff to post as a late guest. Reopen at or after cutoff to verify a read-only room and rejected new positions.
3. Check signed-out mobile and projector views against the acceptance scenarios. Verify the public URL, metadata, latest activity and close time. Confirm the repo and Supabase project are ready for submission. Check any bell extension only after the separate room exists.
