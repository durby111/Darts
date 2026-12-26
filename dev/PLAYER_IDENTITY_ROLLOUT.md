# Player accounts on a shared tablet: review and rollout plan

**Status: built and tested on local emulators, switched off, not deployed.**
No Firebase rule, live account, live match or production page was changed.
Nothing below happens until Mike approves it.

## What it does

Several people sign in on one tablet at the same time, and each confirms which
seat in the current game is theirs. When the game ends, each linked player's own
result is saved to that player's own history. Everyone else stays a guest.

- Works the same way in V2, V3 and V4, for hand scoring and Omni.
- **Players and stats** is a new button in the existing account dialog.
- Signing in links nobody. A link takes a tap and a confirmation, for each game.
  Names are never used to decide who someone is, so two players called Mike are fine.
- A scorekeeper who isn't playing gets no record.
- 121 Co-op stays one countdown with alternating throwers. Each partner's record
  has the shared team result plus their own average, checkouts, highest checkout
  and dart map. The average is the same one the 121 board shows.
- History totals are worked out from raw points, darts and marks across all games.

Players can link late, even after the finish. The confirmation says that turns
already thrown are included. Only finished games are saved. Undoing the finish
withdraws the result; finishing again corrects it.

## How it stays secure

| Risk | Protection |
|---|---|
| One player's sign-in reaching another's data | Each person has a separate in-memory Firebase app. It writes only under that person's account ID. |
| Someone reading or changing another history | Server rules allow only the verified owner. No scorekeeper access, no list across users, no deletes. |
| A made-up link on a tampered tablet | The server needs a consent record written by that account, with the server's own time, before it takes a result. |
| Two accounts on one seat, or one account on two | A seat claim and the consent record must be written together. The rules refuse either conflict. |
| Old, unconfirmed or anonymous sign-ins | Sign-in must be fresh, with a confirmed email. Server writes need a sign-in from the last 12 hours. |
| Repeats and out-of-order saves | One record per player and game. A revision can only go up, for 24 hours after the first save. |
| Leftovers on the tablet | Closing or reloading the page signs everyone out. Email, password and tokens are never saved. The account ID, scores and a short label are; the label is the account's display name, or the part of the email before the @. |

**What this does not prove:** the scores are honest. It proves whose history a
result belongs to. While two people are signed in, either could tap to link the
other's account, so sign out when leaving the board.

It does not touch the Omni sign-in, the anonymous scorer sign-in, tournament
records or the retired roster. Tournament and existing recorded matches keep
their own results and cannot be linked.

## Where things are

| Path | Purpose |
|---|---|
| `v4/js/identity/` | Shared modules. Copied to V2 and V3 by `scripts/sync_identity.py`. |
| `v4/js/identity/config.mjs` | The release gate: `enabled`, `selfServiceSignup`, `project`. |
| `v4/js/identity-scorer.js`, `v3/identity-scorer.mjs` | Connect each scorer. |
| `dev/player-identity/candidate.fragment.rules` | Rules to add. Not deployed. |
| `dev/player-identity/compose_rules.py` | Adds them to a *copy* of the live rules. |
| `tests/identity/` | Unit, emulator and browser tests. |

The earlier prototypes were inspected. `shared-player-auth.js` supplied the
separate in-memory app and the fresh, verified sign-in checks. It closes before
the game starts, so it could not save anything later. `history-attribution`
supplied the consent record, seat identity, rising revisions and add-only rules.
Its board account, token service and phone QR step are not needed when each
player signs in on the tablet. Both prototypes are unchanged and still disabled.

## Tests

Needs Node 22, Java, Playwright with Chromium, and `firebase@10.13.2` plus
`firebase-tools` in a folder outside the repository. The Firestore emulator JAR
was checked against the SHA-256 in `REAL_ACCOUNT_ROLLOUT.md`.

```bash
export BLAKEOUT_QA_MODULES=/path/to/node_modules FIRESTORE_EMULATOR_JAR=/path/to/cloud-firestore-emulator.jar
```
```bash
node --test tests/identity/ledger.mjs
```
```bash
node tests/identity/accounts_emulator.mjs
```
```bash
node tests/identity/browser.mjs
```

Results on December 26, 2026, on this branch merged with production `e59b3c1` (PR 49):

| Suite | Result |
|---|---|
| Counters, seats, outcomes, waiting results | 9 of 9 |
| Real emulated sign-in with the candidate rules | 25 of 25. Two live accounts, duplicate names, non-playing scorekeeper, sign-out and return, consent, repeats, undo, offline, read and write refusals, old and forged sign-ins, tampered device, sign-up |
| V2, V3 and V4 in Chromium | 12 of 12. Omni 121 Co-op (saved averages match the board), Omni Cricket with the internet lost, hand-scored 301 with reload and undo, and the feature switched off |
| Existing Node suites | 60 files, same outcome with and without this change. 51 pass; 8 fail the same way without it and 1 needs a module path this machine lacks. |
| Existing browser suites | 40 files. 38 pass, including both upgrades from the production build. `chicago_starter.py` and `game121_density_ui.py` fail the same way without this change. |

Run the browser suite for one version at a time with `ONLY=/v2/dev/`, `/v3/` or
`/v4/` on a slow machine.

Not tested: a real tablet, a real Omni board, live Firebase, Safari, real email
delivery, and offline start-up with the feature on.

## Decisions for Mike

1. **Approve adding the new Firestore rules**, first to the test project, then to production.
2. **Sign in again after each reload?** This is how it works now. Staying signed
   in is easier, but anyone who picks up the tablet could then use the accounts.
3. **Open self-service sign-up?** The code exists and stays off. Recommended: start
   with Mike's and Blake's existing accounts and decide later.
4. **Deleting history.** Players cannot delete results themselves; an administrator
   can. Decide how long to keep them and who handles a request.
5. **Opponents' names are not saved** in a player's history. Recommended: keep it so.

## Prerequisites

- [ ] Someone with owner access to the Firebase projects `blakeout-darts-dev` and `blakeout`.
- [ ] The rules **currently published** in each project, copied from the console.
      They may differ from `firestore.rules`. Never deploy the repository file as is.
- [ ] Mike and Blake each have their own account in `blakeout`, and each email is
      confirmed. Omni accounts made in the console may not be, and an unconfirmed
      account is refused.
- [ ] Email/password sign-in is on, and email enumeration protection is on.
- [ ] The web API key allows Identity Toolkit, Secure Token and Cloud Firestore from
      `blakeoutdarts.com`.
- [ ] Free-plan room. Each linked player costs about 2 writes to link and 1 to save,
      plus a few reads. Opening history reads one document per game, up to 1,000.

## Rollout

**Stage 1, test project** (`blakeout-darts-dev`, made-up accounts only)

This project does not use `firestore.rules`. Its rules are either deny-all or a
version of `dev/backend-setup/firestore.isolated-candidate.rules` that names one
approved account. The new section passes all tests on top of both. It is wider
than that named list: any account with a confirmed email could keep its own history.

1. Save the published rules as `live.rules` and keep that file for rollback.
2. Build the new file, and check that the only difference is the added section:
```bash
python3 dev/player-identity/compose_rules.py live.rules candidate.rules
```
```bash
diff live.rules candidate.rules
```
3. Run the sign-in and rules tests on top of those published rules:
```bash
BASE_RULES="$PWD/live.rules" node tests/identity/accounts_emulator.mjs
```
4. Publish `candidate.rules` (approved for the test project on December 26, 2026;
   not published yet, because it needs project access and a copy of the live rules).
5. On a test branch, set `project` to the test web config and `enabled` to `true`
   in `v4/js/identity/config.mjs`.
6. Add `https://firestore.googleapis.com` to `connect-src` in `v2/dev/index.html`
   and `v3/index.html`. V4 has no such limit.
7. Refresh the copies and build stamps:
```bash
python3 scripts/sync_identity.py && python3 scripts/release_versions.py
```
8. Serve that branch from an address the test API key allows. On a real tablet,
   play one Omni 121 Co-op, one Cricket and one 501. Reload in the middle, lose
   Wi-Fi before a finish, undo a finish, and check each history from another version.

**Stage 2, production** (separate approval)

1. Repeat steps 1–4 with the rules from `blakeout`. The feature is still off, so
   players see no change. Check that Omni sign-in, rosters and tournaments still work.
2. Set `project` to the production web config, and make the step 5–7 changes in a
   reviewed pull request.
3. After release, Mike and Blake play one linked game each and check both histories.

**Rollback.** Set `enabled` to `false`, run step 7 and release. Scoring carries on
and unsent results stay on the tablet. Then publish the saved `live.rules` if
needed. Do not delete the new collections; they hold players' results.

**Self-service sign-up**, if approved later: set a password policy in the console
first, turn on App Check if possible, check the confirmation email, then set
`selfServiceSignup` to `true`. New accounts must confirm their email before use.
An address that already has an account gets the same message as a new one.
