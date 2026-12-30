<p align="center"><img src="deslop/icons/128.png" width="88" alt=""></p>
<h1 align="center">Deslop for YouTube</h1>
<p align="center">Hides Shorts and AI slop.<br>A free extension for Chrome, Edge and Brave.</p>
<p align="center"><a href="https://chromewebstore.google.com/detail/deslop-for-youtube-hide-s/dmkbjlpihoojdlockbhahlbofiggnmee"><b>Get it from the Chrome Web Store</b></a></p>
<p align="center"><a href="https://github.com/Dytschgo/deslop/actions/workflows/test.yml"><img src="https://github.com/Dytschgo/deslop/actions/workflows/test.yml/badge.svg" alt="Test status"></a></p>

**Without Deslop.** The red tags show what Deslop would hide, and why:

![A video feed with eight videos and a row of Shorts. Two videos are tagged AI label, two Community list, and the row is tagged All Shorts.](screenshots/feed-before.png)

**With Deslop:**

![The same feed with only the four untagged videos left.](screenshots/feed-after.png)

<sub>This is the real extension running on a mock feed. The videos and channels are invented, so no real creator is shown as slop.</sub>

## What it hides

| | How Deslop knows |
| --- | --- |
| **Shorts** | They link to YouTube's Shorts player. The sidebar button and the Shorts tab on channels go too. |
| **AI videos** | YouTube itself labels them as made with AI. |
| **Known slop channels** | They are on [AiSList](https://github.com/Override92/AiSList), a list of about 90,000 channels reviewed by volunteers. |
| **Channels you block** | You pressed **Block slop**. |
| **Words you choose** | They are in the title, such as "AI cover". |
| **Older videos** | They came out before the time you picked, from a week to 5 years. Off until you pick one. |

Channels you subscribe to stay visible, even when they are labelled or listed. Your own blocks, your words and the time filter also apply to channels you subscribe to. You can switch off each filter, and undo your blocks and words one by one.

## Install

1. Open [Deslop in the Chrome Web Store](https://chromewebstore.google.com/detail/deslop-for-youtube-hide-s/dmkbjlpihoojdlockbhahlbofiggnmee). This works in Chrome, Edge and Brave.
2. Press the button to add it. Edge may first ask you to allow extensions from other stores.
3. Refresh YouTube.

It updates itself.

<details>
<summary>Install from the source code instead</summary>

1. [Download the ZIP](https://github.com/Dytschgo/deslop/archive/refs/heads/main.zip) and unzip it somewhere permanent. The browser runs Deslop from that folder.
2. Open `chrome://extensions`, `edge://extensions` or `brave://extensions` and turn on **Developer mode**.
3. Click **Load unpacked** and choose the inner `deslop` folder, the one that contains `manifest.json`.
4. Refresh YouTube.

To update, replace the folder's contents with a new download, press the reload icon on Deslop's card and refresh YouTube.

</details>

## Use it

### Block a channel

Point at a video and press **Block slop**. Everything from that channel disappears.

![A green Block slop button on a video thumbnail](screenshots/block-button.png)

You can undo it. If the channel mostly posts AI content, you can also open the form of the AiSList volunteers and report it yourself.

![The video is gone and a message says Blocked Endless Sleep Rain, with Undo and Open AiSList form](screenshots/block-undo.png)

There is also a button next to **Subscribe** on a video's own page. From the keyboard, press <kbd>Alt</kbd>+<kbd>Shift</kbd>+<kbd>B</kbd> (<kbd>Option</kbd>+<kbd>Shift</kbd>+<kbd>B</kbd> on a Mac).

### The menu

Click the Deslop icon in the toolbar for the switches and counts. The number on the icon is today's slop.

<table>
<tr>
<td valign="top"><img src="screenshots/menu-dark.png" width="300" alt="The menu: 1,284 slop videos blocked, and a switch for each filter"></td>
<td valign="top"><img src="screenshots/menu-open.png" width="300" alt="The menu with every section open: Recently hidden, Your channels and Report to AiSList"></td>
</tr>
</table>

<sub>Example numbers. The menu follows your light or dark mode.</sub>

- **Only newer videos** sets how old a video may be on the home page and in suggestions. Search is left alone, because you may want an old video there.
- **Hide by word** takes words or phrases. Only whole words count, so "AI" does not match "rain".
- **More options** has three switches:
  - **Dim instead of hide** fades videos and shows the reason. Shorts and channels you blocked stay hidden.
  - **Warn me on AI video pages** puts a note above the title when you open an AI video through a link. On from the start.
  - **Skip AI in autoplay** plays a suggestion that is not AI instead. It leaves videos you picked and playlists alone.
- **Recently hidden** shows which channels were hidden and why. Press **Allow** if one was a mistake.
- **Your channels** lists the channels you blocked or allowed. **Back up or restore** saves them to a file with your words and switches, for a new computer or browser.
- **Weekly recap** makes a picture of your last seven days to share. It only holds numbers.
- **Report to AiSList** links to AiSList's own form on GitHub.

With **Dim instead of hide**:

![The mock feed with four faded videos, each with its reason on top](screenshots/feed-dimmed.png)

<p><img src="screenshots/recap.png" width="300" alt="Weekly recap: 212 slop videos blocked, with a bar for each day and a count for each filter"></p>

The menu follows your browser's language: English, German, French, Spanish or Italian. The translations have not been checked by native speakers yet, so corrections are welcome in `deslop/_locales`.

### Report a channel

Blocking a channel only affects you. Deslop does not send reports: direct reporting is unavailable until AiSList has documented its submission service and approved Deslop using it.

Until then, **Open AiSList form** opens [their form](https://github.com/Override92/AiSList/issues/new?template=report-ai-channel.md) in a new tab. Deslop fills in nothing. You need a GitHub account, the channel's handle, a reason and a video as evidence. The report is public once you submit it.

## How it decides

Shorts are hidden straight away. Every other video goes through these questions, and the first match wins. The time filter comes on top, for everything except channels you allowed.

```mermaid
flowchart TD
  A[A video is about to appear] --> B{Did you block<br/>or allow the channel?}
  B -->|Blocked| H[Hide]
  B -->|Allowed| S[Show]
  B -->|Neither| W{One of your words<br/>in the title?}
  W -->|Yes| H
  W -->|No| C{On the<br/>community list?}
  C -->|Yes| D{Are you<br/>subscribed?}
  C -->|No| E{Labelled as AI<br/>by YouTube?}
  E -->|Yes| D
  E -->|No| S
  D -->|Yes| S
  D -->|No| H
```

YouTube does not show its AI label in the feed, so Deslop asks YouTube about each video as it gets close to the screen. The answer also has the date it came out. An answer is about 0.5 KB and is remembered for days. New videos stay invisible until they are checked, usually about half a second and never more than 1.2 seconds.

Search, the home feed and suggestions are filtered. Channel pages, playlists and your history are not filtered for AI, because you chose to open those.

## Privacy

The full [privacy policy](PRIVACY.md) in short:

Deslop has no server, account or analytics. It connects to two places:

| Where | What for |
| --- | --- |
| **YouTube** | Asks about the videos on your page, without your account, so it does not affect your history or recommendations. To recognise your subscriptions, it reads your own YouTube pages while you are signed in. |
| **GitHub** | Downloads the community list about twice a day. Channels are compared inside your browser. |

Nothing is sent to AiSList. Your blocks, words, counts and subscriptions stay in your browser. Your switches use browser sync, if you have that turned on.

## Limits

- **Some slop gets through.** If YouTube has not labelled a video and nobody has listed the channel, Deslop cannot tell. In a sample of videos from listed channels, about half had no label.
- **Some good videos get hidden.** YouTube's label also covers things like real videos with some AI footage. Try turning off **Animated or lightly altered too** first.
- **Hiding a lot changes what you see.** YouTube fills the gaps with its next suggestions, which are often older. **Only newer videos** helps with that.
- **The Shorts player is not filtered** if you switch Shorts back on and swipe through it.
- **A YouTube redesign can break it.** If that happens, please [open an issue](https://github.com/Dytschgo/deslop/issues).
- **Signed-in home feeds and real subscription lists** have not been formally tested yet.

## Deslop for Instagram

A second, separate extension for instagram.com lives in [`instagram`](instagram). It is new and not in the Chrome Web Store yet. To try it, follow **Install from the source code instead** above and choose the `instagram` folder.

- **AI posts** go when Instagram labels the post or the whole account as AI. Choose **Dim** to fade them instead, or **Show** to leave them alone.
- **Reels** can go from the feed, Explore and the sidebar. This is off until you switch it on.
- **Accounts you block** go with one click on **Block slop**, or <kbd>Alt</kbd>+<kbd>Shift</kbd>+<kbd>B</kbd>.
- **Words you choose** hide posts by their caption.

Accounts you follow stay visible unless you block them or a caption contains one of your words. On a profile you open yourself nothing is hidden: caught posts are faded with the reason. A post you open says why it would be caught. AI that Instagram has not labelled still gets through, and it cannot change the phone app.

It only reads what Instagram already sent to the page and makes no requests of its own. See its [privacy policy](PRIVACY-INSTAGRAM.md). It is not affiliated with Instagram or Meta.

## For developers

Plain JavaScript, with no build step and no dependencies. The extension is in [`deslop/`](deslop):

| File | Job |
| --- | --- |
| `content.js` | Finds videos, checks them, and adds the buttons |
| `page.js` | Reads which channel each video belongs to |
| `subscriptions.js` | Works out whether you are subscribed |
| `worker.js` | Keeps the community list, your choices and the counts |
| `hide.css` | Does the actual hiding |
| `popup.*` | The menu |
| `backup.*`, `recap.*` | Their own pages |
| `common.js` | Settings and helpers they share |
| `_locales/` | All texts, in five languages |

The tests need Node 22 or newer, OpenSSL, and Brave, Chromium or [Chrome for Testing](https://googlechromelabs.github.io/chrome-for-testing/). Regular Chrome does not work, because it no longer lets scripts load extensions.

```sh
node test/run.mjs         # 165 checks against a fake YouTube
node test/faults.mjs      # breaks Deslop in 34 ways to check that the tests notice
node test/instagram.mjs   # the same for the Instagram extension, 81 checks
node test/faults.mjs 1/1 instagram  # and 29 ways to break it
node test/feed-shots.mjs  # remakes the feed screenshots above
```

Set `BROWSER` to the browser's path if it is not found. The tests cannot reach YouTube, GitHub or AiSList, and they fail if Deslop tries to contact the submission service.

## License and credits

Deslop's code is under the [MIT License](LICENSE). That does not cover the channel list, which has its own non-commercial license.

The channel list is [AiSList](https://github.com/Override92/AiSList) by Override92 and its contributors, used under CC BY-NC 4.0 and downloaded when Deslop runs. Deslop is not affiliated with AiSList, YouTube or Google.
