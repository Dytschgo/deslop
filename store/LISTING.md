# Chrome Web Store listing

Copy each part into the matching field of the [developer dashboard](https://chrome.google.com/webstore/devconsole). The title and short summary come from the `name` and `description` texts in `deslop/_locales`.

## Store listing

**Description**

```text
Deslop for YouTube hides Shorts and AI slop, so your feed is made of videos you might want to watch.

WHAT IT HIDES
• Shorts, in feeds, search and the sidebar
• Videos YouTube labels as made with AI
• Channels on AiSList, a community list reviewed by volunteers
• Channels you block yourself
• Videos with words you choose in the title
• Older videos, if you only want new ones

YOU STAY IN CONTROL
• Each filter has its own switch
• Channels you subscribe to stay visible, even when they are labelled or listed
• "Recently hidden" shows what was hidden and why. Press Allow to bring a channel back
• Prefer to see what was caught? Dim videos instead of hiding them
• Get a note when a link opens an AI video, and skip AI in autoplay
• Back up your blocks and words to a file
• Choose whether Deslop may ask YouTube about videos
• Block a channel from any video with one click or Alt+Shift+B, and undo it if you change your mind

HELP OTHERS
Found a slop channel nobody has listed? Deslop links to the form of the AiSList volunteers, so you can report it yourself. Deslop never sends reports.

PRIVATE AND FREE
No account, ads or analytics. Your blocks and counts stay in your browser. The code is open source: https://github.com/Dytschgo/deslop

GOOD TO KNOW
• Slop that YouTube has not labelled and nobody has listed can still get through
• YouTube's label also covers some real videos with a little AI in them. If too much is hidden, turn off "Animated or lightly altered too"
• New videos appear about half a second later while they are checked

The channel list is by AiSList, used under CC BY-NC 4.0. Deslop is not affiliated with AiSList, YouTube or Google.
```

| Field | Value |
| --- | --- |
| Category | Entertainment, or the closest one offered |
| Language | English. The dashboard then offers German, French, Spanish and Italian: paste the texts from [descriptions](descriptions) |
| Store icon | `icon-128.png` |
| Screenshots, in order | `1-before-after.png`, `2-block.png`, `3-switches.png`, `4-hidden.png` |
| Small promo tile | `promo-440x280.png` |
| Homepage URL | https://github.com/Dytschgo/deslop |
| Support URL | https://github.com/Dytschgo/deslop/issues |
| Mature content | No |

## Privacy

**Single purpose**

```text
Hide Shorts and AI-made videos on YouTube.
```

**Why it needs `storage`**

```text
Saves the user's switches, blocked and allowed channels, words to hide, counts of hidden videos, results of earlier checks and a copy of the community channel list, so filtering works without checking everything again.
```

**Why it needs access to sites**

```text
www.youtube.com: the content scripts find video cards on the page, check whether YouTube labels them as made with AI, hide the ones the user filters out and add the Block slop button. The extension only works on this site.
```

**Remote code:** No. Everything that runs is in the package. The community list is a plain text file of channel IDs and is only used as data.

**Data usage**

Tick **Website content**, because the IDs of videos on the page are checked with YouTube.

Then read the three statements and tick them if you agree. They match how Deslop works: data is not sold, not used for unrelated purposes and not used for credit decisions.

**Privacy policy URL**

```text
https://github.com/Dytschgo/deslop/blob/main/PRIVACY.md
```

## Distribution

Free, all regions. For a first try, set the visibility to **Private** and add testers in the account settings.

## Test instructions

```text
No account is needed. Open https://www.youtube.com/results?search_query=ai+generated+animals. Videos YouTube labels as made with AI and all Shorts are hidden. Open the toolbar menu and turn the switches off to see them again. Point at any video and press "Block slop" to hide its channel, then press Undo. "Open AiSList form" only opens a public GitHub form. Please do not submit it while testing, because reports go to real volunteers.
```

## Making the files again

```sh
node test/shots.mjs && node test/feed-shots.mjs && node store/make.mjs
git archive --format=zip -o deslop.zip HEAD:deslop
```
