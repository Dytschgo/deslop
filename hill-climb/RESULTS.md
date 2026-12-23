# Results: 2.1.0 to 2.2.0

Measured on 23 December 2026 on one Mac, in Brave, signed out. Scored with frozen model `1`. Self-reviewed; no independent evaluator has checked it.

**Score: 45 to 75.5.** The plausible range went from 38-52 to 69-81.

| What | Before | After |
| --- | --- | --- |
| Slop visible on a fresh search page (5 loads before, 10 after) | 2.4 video-seconds, clear after 1.4 s | 0 in all 10 loads |
| Slop visible on a repeat visit (3 loads each) | 0.4 to 0.6 video-seconds | 0 in all 3 |
| Lookups for that page | 20 | 8 to 10 |
| Size of one lookup | 60.5 KB | 0.5 KB, same answer on 120 of 120 videos |
| After an outage, slop hidden within 75 s | 5 and 0 of 13 | All of it, in both runs |
| Blocking a channel with storage full | Failed | Saved |
| Main-thread time with 12 scrolls | About 7% more than without Deslop | About 1% more by median, 4.5% by mean |
| Tests in the project | None | 57 offline checks in 34 s, 10 of 10 runs clean, 15 of 15 planted faults caught |
| Blocking from the keyboard | Not possible | Alt+Shift+B |
| "On" switch contrast in light mode | 1.7:1 | 4.3:1 |

## The cost

Videos now wait for their check, so on a first visit good videos appear about half a second later (medians 461 to 695 ms over 10 loads, longest 1,040 ms). On repeat visits the median delay is zero. The wait is capped at 1.2 s, even if a check hangs. In 50 page loads no feed was blank; in one, a video was still waiting when the page was inspected.

## Decisions

| ID | Decision | Evidence |
| --- | --- | --- |
| T1 | Kept | First version missed 1 of 13 planted faults; the weak test was fixed |
| R1, R2, R3 | Kept | Outage, full-storage and restart tests |
| C1 | Kept | 120 of 120 same answers; falls back to the full request |
| P2 | Kept | 50% or more fewer lookups on the slop page. Ordinary pages gain less, as fewer channels are listed |
| B1, U1 | Kept | Tests for both |
| L4, zero visible slop | Kept | Target was 10x less; measured zero at 50 ms sampling |
| L3, channel memory | Abandoned | Best rule caught 17% of unlabelled slop, target 33% (110 listed and 137 ordinary channels, 1,947 videos) |
| L5, detector | Abandoned | A title-only prototype caught 10% at 1% wrong hides, target 50%. Pictures and sound were not tried |

## Scorecard

| Dimension | Weight | Before | After | Range | Why not higher |
| --- | --- | --- | --- | --- | --- |
| Blocking quality | 25 | 60 | 75 | 65-80 | 47% of videos from listed channels carry no label, so new slop channels still get through |
| UX and accessibility | 15 | 55 | 75 | 70-80 | No testing with other people |
| Performance | 20 | 45 | 85 | 80-90 | Ordinary pages still need a check for most videos |
| Reliability | 20 | 35 | 75 | 70-80 | Does not notice when YouTube changes its layout |
| Testing | 15 | 20 | 70 | 65-75 | The suite uses a fake YouTube, so it cannot notice real site changes. It has since passed on Windows and in the GitHub workflow; not rescored |
| Operations | 5 | 55 | 60 | 50-65 | No releases |

## Still open

- S1: signed-in home feed and real subscriptions, in the user's own browser.
- S2: ask AiSList about their report service. No real report has been sent.
- True rate of wrong hides. In 198 ordinary search results 12 were hidden; nobody has judged them all.

Work stopped here because every item that could be done locally is finished or abandoned. Reopen if YouTube changes its layout or label, if AiSList changes its format, or if wrong hides pass 2%.
