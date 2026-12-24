# Deslop privacy policy

Last updated: 24 December 2026

Deslop is a free browser extension that hides Shorts and AI-made videos on YouTube. It has no server, no account, no ads and no analytics. The developer receives no data from it.

## What stays in your browser

Deslop saves these on your device:

- your switches, and the name you chose for reports
- the channels you blocked or allowed, and the reports you sent
- counts of hidden videos, and up to 40 recently hidden channels with an example video
- which videos were already checked, so they are not checked again
- the channels you subscribe to, read from your own YouTube pages, so they are not hidden
- a copy of the community list

Your switches and report name use the browser's sync storage. If browser sync is on, your browser's maker copies them to your other devices.

## What leaves your browser

| Sent to | What | When | Why |
| --- | --- | --- | --- |
| YouTube | The IDs of videos on the page you are viewing | While you browse YouTube with Deslop on | To find out whether YouTube labels them as made with AI, and which channel they belong to. Sent without your YouTube login. |
| YouTube | Requests for your subscriptions page and, if needed, a video's page | When a channel is about to be hidden and **Let my subscriptions through** is on | To avoid hiding channels you subscribe to. Sent with your YouTube login, as when you open those pages yourself. |
| GitHub | A download request with no information about you or what you watch | About twice a day | To update the community list. |
| AiSList (`api.aisloplist.com`) | The channel's handle, the address of one example video, and the name you chose, or "Anonymous" | Only when you press **Send to community** or **Send**, or for each channel you block if you turned on **Send every channel I block**, which is off by default | So volunteers can review the channel for the community list. |

As with any internet request, these services can see your IP address. They handle what they receive under their own policies: [YouTube](https://policies.google.com/privacy), [GitHub](https://docs.github.com/site-policy/privacy-policies/github-general-privacy-statement) and [AiSList](https://aisloplist.com/bot_pp.html). AiSList may publish reports and keep them indefinitely, so do not use a name you want to keep private.

If you choose the GitHub form instead, Deslop opens it with the channel and example video filled in. Nothing is sent until you submit it.

## What Deslop does not do

It does not sell data, use it for advertising or credit decisions, or share it with anyone except as described above. It runs only on `www.youtube.com`.

Deslop's use of information complies with the [Chrome Web Store User Data Policy](https://developer.chrome.com/docs/webstore/program-policies/user-data-faq), including the Limited Use requirements.

## Deleting your data

Removing Deslop from your browser deletes what it saved on that device. You can remove single channels in the menu, under **Your channels**. To ask about a report you already sent, contact [AiSList](https://github.com/Override92/AiSList/issues).

## Changes and contact

Changes to this policy appear on this page, with the date above. For questions, [open an issue](https://github.com/Dytschgo/deslop/issues). Issues are public, so leave out personal details.
