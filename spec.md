# Health Futures live market

Spec Kit · 10 December 2026

Health Futures lets adult guests take either side of an illustrative fitness goal with fictional play chips. Guests can join during the demo or from the same link until a fixed cutoff.

## User scenarios and acceptance

### P1 · Take a side and see the room move

The first room labels its illustrative goal. A signed-out visitor sees the goal question, exact participation cutoff in Singapore time, Back and Doubt, the share of chips and the latest five real guest actions. An empty room invites the first participant. The same shareable URL works on phones and the projector. At the cutoff it becomes read-only for guests and still shows totals, activity and the separate goal date.

An adult guest taps a side, chooses 10, 50 or 100 chips, confirms age and a public alias on the first action, and reviews the consequence before confirming. Back reserves a pledge paid only on success. Doubt risks the chips for up to 1× net profit on a miss. A server receipt shows the stake and updated private balance. Guests can open the shared link later and take a side or add to their existing side until the fixed cutoff. Side switching and self-participation are rejected.

**Acceptance** · Two phones take opposite sides. The phones and a signed-out projector agree on the split, account count and latest activity. A guest opening the shared link later can participate before cutoff. At and after cutoff the same link shows the locked room. Reconnect catches up to the current state. A double tap or retry after close returns the same receipt and produces one debit. A second guest may use the same intent key independently. Bets at or after close are rejected.

### P1 · List one timed goal privately

The adult challenger enters measurements and confirms all four private checks (adult, not pregnant, no history of an eating disorder and no known contraindication), chooses a 10–100% stake in ten-point steps (default 100%), and previews and consents to exactly what goes public. Listing reserves the selected portion of a fixed 5,000-chip fictional month. Participants start with 1,000 separately spendable chips per identity. Each identity can list one challenge. The host picks a fixed participation cutoff strictly after room opening and before the goal deadline. The public preview shows the alias, consented loss and duration, stake percentage, cutoff and goal date. Measurements, attestations, ownership mapping and balances stay private. Attestation answers are discarded after validation.

**Acceptance** · Use synthetic test cases for goal admission. Check a raw BMI just below 23 that displays as 23.0, an example that exceeds both limits and a goal exactly at the pace limit. Invalid or missing inputs, any failed attestation and absent consent block listing. A retry creates one room and one reserve. A guest cannot read another guest’s balance or any private measurement. Derive the goal deadline from the listing date in Singapore and show it separately from the fixed betting close.

### P1 · Nominate a charity privately

In goal setup, the host may name one charity, including one they would rather avoid supporting. The name stays private and leaving it blank keeps the generic simulated charity counter. On a miss only, the remaining challenger deposit after Doubt profits is allocated to that counter in play chips, including any rounding remainder. The nomination does not change participant credits. No real money, donation or transfer is involved.

**Acceptance** · A room can open without a nomination. A nominated name never appears in the guest preview, share link or activity. For a 500-chip deposit and three equal 200-chip Doubt positions, a simulated miss credits 498 chips of Doubt profit and allocates the remaining 2 to the counter. Success and void produce no allocation.

### P2 · Ring the bell from a separate room

Once the two-phone timed room works, a second consenting host can open a separate 90-second auction if time permits. A fresh accepted position with fewer than ten seconds left extends the deadline to ten seconds after acceptance, up to 120 seconds from the bell. The timed market stays open through event voting.

**Acceptance** · Rehearse an accepted position in the final five seconds, a replay that does not extend, a simultaneous close that respects the extension, and a reconnect after expiry. A locked room shows the actual close and the goal date with time remaining.

## Requirements and scope decisions

- **FR-001** · Call the split “share of chips” and show distinct accounts separately. Fictional chip totals represent activity. Mark chips as fictional and non-transferable, with no cash value. Participation is adults-only. Show that the demo gives no medical advice.
- **FR-002** · Apply the demo admission rules below before opening a room. Reject missing, non-finite or non-positive inputs, non-integer weeks and failed attestations. Advise speaking to a clinician if an attestation fails.
- **FR-003** · Keep listing, position and balance changes atomic, with one durable receipt per accepted intent.
- **FR-004** · Surface penalty-free withdrawal. An open or locked room may void and return each reservation once. Keep the reason private.
- **FR-005** · Success/miss accounting is a projection for event scope. On success return deposit principal to the restricted reserve and count only Back and Doubt stakes as earnings. On a miss, return backing and doubter principal, cap the doubter profit pool at the smaller of deposit and Doubt total, floor credits per aggregated doubter, and assign the remainder to the simulated charity counter. Checked totals must conserve chips. The nomination changes only the simulated destination of the miss remainder.
- **Release scope** · Use an explicitly labelled illustrative goal and record only genuine guest actions. Live weigh-ins, automatic rapid-loss warnings and final success/miss posting belong to a real-goal release. A named real goal needs specific consent, recoverable host access, the private warning and withdrawal path, and a credible way to return and resolve.

## Goal admission

- Calculate starting BMI as starting weight divided by height in metres squared. Calculate target weight as starting weight minus requested loss. Use exact decimal arithmetic and display rounded values only.
- Limit total loss to the smaller of 10% of starting weight and the weight above a BMI of 18.5. Round the allowance down to the nearest 0.5 kg and clamp it at zero. The minimum number of weeks is the requested loss in kilograms rounded up, equivalent to a 1 kg/week cap.
- A raw BMI below 23 or a zero loss allowance blocks listing. Then check the total loss and pace limits, returning the total-loss verdict first if both fail and displaying both reasons. These thresholds determine demo admission.
- For an eligible assessment, the example is 7.5% of starting weight rounded to the nearest 0.5 kg with ties rounded up, capped at the allowable loss. The example duration is this loss divided by 0.5 and rounded up. Keep examples private and omit them for ineligible guests.
- Set the goal deadline by adding seven calendar days per requested week to the listing date in Singapore. Show the participation cutoff and goal deadline separately. Faster or larger loss carries no additional reward.

## Indicator admission

- Weekly physical activity, systolic blood pressure and LDL cholesterol each have a ceiling on the planned change, a shortest and a longest duration, and one private example goal. `assess_indicator` returns the verdict and the listing transaction re-checks it. [Limits and sources](evidence.md)
- The setup form leads with the indicator choice, pre-fills the example for the chosen indicator, shows the limits and the goal date before the preview, and links the sources.
- Blood pressure and LDL cholesterol goals need the clinician-guided attestation and carry a warning against changing medication for a goal. Baseline readings are never collected.

## Key entities

A challenge has a private owner, an optional private charity nomination and a public room, with separate market and goal deadlines. A participant has a public alias and private wallet with separate spendable and reserved balances. A position is a private record of one accepted intent, with a minimal public activity entry and a private receipt.

## Recoverable accounts and other health goals

- Guests can join an illustrative room without an account. To save their play chips and bets, they verify an email and set a password on their existing Supabase account. Switching to an existing account requires confirmation. Public signup and password resets require a production email sender.
- Hosts can choose weight loss, LDL cholesterol, systolic blood pressure or weekly physical activity. The weight path keeps its eligibility checks. LDL and systolic pressure goals require the host to confirm that they set the change with a clinician. The room publishes only the chosen indicator and planned change, with the host’s consent. The app does not collect raw lab or blood pressure readings or suggest clinical targets. [Singapore ACE lipid guidance](https://www.ace-hta.gov.sg/healthcare-professionals/ace-repository-for-clinical-guidelines/lipid-management-focus-on-cardiovascular-risk/) · [American Heart Association Life’s Essential 8](https://www.heart.org/en/healthy-living/healthy-lifestyle/lifes-essential-8)

## Measurable outcomes

A new visitor can explain the question and the two choices within five seconds of seeing the signed-out page. One demo succeeds with two participating phones and one signed-out projector, with matching totals and two real rows. The timed room passes its retry, expiry, eligibility and privacy checks before submission. Bell checks apply before opening the second room.
