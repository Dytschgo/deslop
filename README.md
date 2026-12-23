# Deslop

A Chrome and Brave extension that cleans up YouTube. It hides:

- Shorts
- videos YouTube labels as made with AI
- channels on the community-run [AiSList](https://aisloplist.com)
- channels you block yourself

Channels you subscribe to are let through, and every filter has its own switch.

<img src="screenshots/menu-dark.png" width="348" alt="Deslop menu with a count of blocked videos and a switch for each filter">

## Install

1. Download this repository and unzip it.
2. Open `chrome://extensions` or `brave://extensions` and turn on **Developer mode**.
3. Click **Load unpacked** and choose the `deslop` folder.

## Privacy

- To find AI labels, Deslop asks YouTube about the videos on your page. Those requests are sent without your account.
- To recognise your subscriptions, it reads your own YouTube pages. The result stays in your browser.
- Reports go to AiSList only when you press Send, or if you turn on automatic sending. A report contains the channel, one example video and the name you chose.

## Limits

- Slop that nobody has labelled or listed gets through.
- A YouTube redesign can break it.
- Signed-in home feeds and real subscription lists have not been tested yet.

## Credits

The channel list is by [AiSList](https://github.com/Override92/AiSList), used under CC BY-NC 4.0 and downloaded when the extension runs. This project is not affiliated with AiSList or YouTube.
