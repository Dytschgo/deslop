# Deslop improvement plan

**Carried out; see [RESULTS.md](RESULTS.md).**

Version reviewed: 2.1.0. Scoring model: `1`, frozen on approval (23 December 2026). Self-reviewed; no independent evaluator has checked it.

## Decision summary

**Score: 45 of 100, plausibly 38 to 52.** The filters work. Failure handling, tests and data use are the weak parts.

| Track | Biggest problem | Measured |
| --- | --- | --- |
| Blocking and UX | Slop is visible before it disappears | 0.9 to 1.6 s on a fresh search page (5 loads) |
| Testing | No tests ship with the project | 0 in the repo; scratch scripts need live YouTube |
| Performance | Each check downloads far more than it uses | 57 KB per check, where 0.7 KB gave the same answer on 20 of 20 videos |
| Reliability | Failed checks are not retried | After an outage, 0 and 2 of 12 slop videos were hidden 75 s later |

**First wave:** T1 tests, R1 retry failed checks, R2 storage cleanup, C1 light lookups. These lead because three fix proven faults and T1 protects the rest.

**"Go" authorizes** working through every `ready-local` item below, on this machine and in the project's repository. It does not cover store publishing, contacting AiSList, or sending real reports.

## What was measured

| ID | Check | Result |
| --- | --- | --- |
| B-EXP | Fresh search page, 5 loads | 13 slop videos hidden each time; median 1.2 s until clear; about 0.94 MB downloaded |
| B-EXP | Same page again, 3 loads | 0.2 to 0.4 s until clear |
| B-ACC | 198 videos from 12 ordinary searches | 12 hidden (6%): 10 by the community list, 2 by YouTube's label |
| B-ACC | 53 channels sampled from the community list, one video each | 30 badged, 6 labelled in the description only, 17 not labelled (32%) |
| B-PAY | 20 lookups, full and light | 57,386 and 653 bytes; same answer on all 20 |
| B-FAULT | Lookups fail for 12 s, then recover (2 runs) | 0 and 2 of 12 slop videos hidden after 75 s |
| B-FAULT | Storage full | Blocking a channel fails |
| B-CPU | Search page with 12 scrolls, 6 loads each | About 7% more main-thread time, within run-to-run noise |
| B-A11Y | Keyboard and contrast | No keyboard way to block from a feed; "on" switch is 1.7:1 against white, target 3:1 |

Storage fills at roughly 57,000 checked videos (143 bytes each, about 10.5 MB in total, 2.4 MB of it the list). At 200 new videos a day that is about nine months.

At least one of the 12 hidden videos looks like a wrong hide: a review of an AI product, not AI slop. One listed channel also appears to belong to a real company. Nobody has judged all 12 by hand, so there is no true error rate yet.

### Gaps

- The signed-in home feed and real subscriptions are untested. This needs the user's browser.
- No real report has been sent.
- Suggested videos vary too much between loads to benchmark, so timing uses a search page.
- One Mac, one network, Brave only. The label sample is one video per channel.

## Scorecard

| Dimension | Weight | Score | Range | Target | Why |
| --- | --- | --- | --- | --- | --- |
| Blocking quality | 25 | 60 | 50-70 | 85 | Catches labelled and listed slop, but late, and wrong hides are hard to notice |
| UX and accessibility | 15 | 55 | 45-65 | 85 | Clear menu; mouse-only blocking |
| Performance | 20 | 45 | 40-50 | 90 | Heavy lookups; small CPU cost |
| Reliability | 20 | 35 | 30-40 | 90 | Two proven faults |
| Testing | 15 | 20 | 15-25 | 85 | Scripts found real bugs but are not part of the project |
| Operations | 5 | 55 | 45-65 | 80 | Few permissions; no version history when measured |

Scoring anchors, guardrails and alternative weights are in [model.json](model.json). Scores change only from new measurements, never from finished tasks.

## Work, in order

| ID | What | Predicted gain | Done when |
| --- | --- | --- | --- |
| T1 | Offline tests with planted faults | 5.3 to 7.5 | Under 60 s, 10 of 10 runs agree, every planted fault caught |
| R1 | Retry failed checks | 3.6 to 6.3 | Hidden count matches a normal run within 75 s of an outage |
| R2 | Clean up old results | 3.0 to 4.4 | Blocks save with storage full; cache under 3 MB |
| C1 | Light lookups | 5.0 to 7.0 | Under 2 KB per check, same answers on 100 videos |
| P2 | Hide listed channels instantly | 3.0 to 6.2 | Listed channels never visible on regular videos; 30% fewer checks |
| B1 | "What was hidden and why", with allow | 1.8 to 3.5 | A wrong hide is fixed in 2 clicks |
| U1 | Keyboard blocking, clearer switches | 2.3 to 3.3 | Works without a mouse; 3:1 contrast |
| R3 | Automatic reports survive a restart | 0.6 to 1.2 | Sent once after a restart |
| L3 | Channel memory (hypothesis) | 0 to 2.0 | Catches a third of unlabelled slop, under 1% extra wrong hides |
| L4 | Zero visible slop (moonshot) | 0 to 2.0 | 10x less visible slop, page under 5% slower |
| L5 | On-device detector (moonshot) | 0 to 3.0 | Catches half of unlabelled slop, under 1% wrong hides |

T1, R1, R2 and C1 can start together, but all but T1 touch `content.js` or storage, so they merge one at a time. P2 needs T1. L3 needs C1 and B1. L4 needs P2. L5 needs T1 and L3.

**Waiting on others:** S1, a signed-in check by the user. S2, asking AiSList about their report service before a store release.

**Declined:** our own voting server (AiSList already has the community), hiding by title keywords (hides videos about AI), a rewrite (about 1,000 lines, working).

### If priorities differ

T1 leads under balanced and trust-first weights. C1 leads if speed matters most. P2 leads if blocking matters most, but still needs T1. Reproduce with `node hill-climb/score.mjs`.

## Levels

| Level | Starts when | Finished when |
| --- | --- | --- |
| 0 Baseline | Scope known | This plan is approved and the model frozen |
| 1 Foundation | Proven faults named | T1, R1, R2 done; no lost blocks |
| 2 Excellence | Level 1 done | C1, B1, U1, R3 done; score 75 or more |
| 3 Differentiation | A third of known slop is unlabelled | L3 meets its numbers |
| 4 Exceptional | Lookup delay limits blocking | P2 and L4: 10x less visible slop |
| 5 Delusional | Lists and labels always lag new channels | L5 catches half of unlabelled slop on channels it has never seen |

**Excellent means:** no visible slop from known channels, under 2% wrong hides, every wrong hide fixable in 2 clicks, nothing lost when YouTube or storage fails.

## How each change is accepted

1. Write the prediction and the way it could fail.
2. Make the smallest change.
3. Run all checks, then the matching benchmark before and after on a quiet machine.
4. Keep it only if it meets its "done when" line and no guardrail breaks. Otherwise revert it.
5. Rescore from measurements and move on.

**Stop when** Level 2 is met and the Level 3 to 5 bets are proven or abandoned, when a limit you set is reached, or when only outside items remain. **Reopen when** YouTube changes its layout or label, AiSList changes its format, or more than 2% of hides are reported as wrong.

## Rerun the measurements

From `hill-climb/bench`, with Node 24 or newer and Brave on macOS. Results go to `hill-climb/raw`, which is not published. `accuracy.mjs` first needs a copy of AiSList's channel ID list saved as `raw/aislist-ids-snapshot.txt`.

```sh
node browser.mjs ../../deslop
node accuracy.mjs
node payload.mjs VIDEO_ID [VIDEO_ID ...]
```
