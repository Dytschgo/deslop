# Deslop

A Chrome and Brave extension that cleans up YouTube. It hides:

- Shorts
- videos YouTube labels as made with AI
- channels on the community-run [AiSList](https://aisloplist.com)
- channels you block yourself

Channels you subscribe to are let through, and every filter has its own switch. **Recently hidden** in the menu shows what was hidden and why, and lets you allow a channel again.

To block a channel, hover over a video and press **Block slop**, or focus the video and press Alt+Shift+B.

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
- New videos stay invisible until they are checked: about half a second the first time, 1.2 seconds at most.
- Signed-in home feeds and real subscription lists have not been tested yet.

## Tests

With Node 22 or newer, OpenSSL, and Brave or Chromium:

```sh
node test/run.mjs      # the offline suite
node test/faults.mjs   # breaks the extension on purpose to check the tests
```

Set `BROWSER` to the browser's path if it is not found. The tests cannot reach YouTube or the report service. Measurements are in [hill-climb/RESULTS.md](hill-climb/RESULTS.md).

## Credits

The channel list is by [AiSList](https://github.com/Override92/AiSList), used under CC BY-NC 4.0 and downloaded when the extension runs. This project is not affiliated with AiSList or YouTube.
