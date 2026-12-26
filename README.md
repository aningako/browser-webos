# Browser Plus for webOS

A web browser for **rooted** LG webOS TVs with a built-in ad blocker, a floating TV window, tabs and copy/paste.

**Created by aning with Claude.** Not made or supported by LG.

![Start screen](docs/screenshots/start.png)

**On the TV** (LG 50UR7550): address bar and keyboard

![Address bar on the TV](docs/screenshots/tv-address-bar.png)

<p><img src="docs/screenshots/menu.png" width="49%" alt="Menu"> <img src="docs/screenshots/settings.png" width="49%" alt="Settings"></p>
<p><img src="docs/screenshots/help.png" width="49%" alt="Help"> <img src="docs/screenshots/panic.png" width="49%" alt="Panic screen"></p>

(The other screenshots are from a desktop test; the TV uses LG's own font.)

## What it does

- **Ad blocker**: blocks ad and tracker servers, pop-ups, pop-unders and ad redirects, and hides leftover ad boxes. You can turn it off per site or hide an ad by hand.
- **Video helpers**: presses "Skip ad", starts a video when you click it, and restores a video lost behind a blocked ad.
- **TV view**: live TV (antenna) or HDMI in a corner window over any website. Needs the second package.
- **Tabs**: up to 6 pages, each remembering its scroll position and video time.
- **Copy, paste and search** selected text.
- **Bookmarks and history** shared by all sites, with import from the LG Web Browser.
- **Panic button**: `0` covers the screen with code rain and pauses videos; `0` again brings everything back.

## Requirements

- A **rooted** TV with [Homebrew Channel](https://github.com/webosbrew/webos-homebrew-channel) with root working. Saved settings, bookmarks and TV view go through its service.
- Tested only on an LG 50UR7550 (webOS 10.3.1). Other models and versions are untested.

## Install

**Homebrew Channel:** Settings → Add repository →

```
https://raw.githubusercontent.com/aningako/browser-webos/main/repo/apps.json
```

Install **Browser Plus**, and **Browser Plus TV view** if you want the floating TV window.

**Manually:** download the `.ipk` files from [Releases](https://github.com/aningako/browser-webos/releases) and install them with webOS Dev Manager or `ares-install`.

## Remote buttons

| Button | Action |
|---|---|
| Red | Start screen |
| Green | Address bar |
| Yellow | Menu, settings, help |
| Blue | TV view on / off |
| Back | Previous page; twice on the first page to exit |
| 0 | Panic screen on / off (also while typing, so use the on-screen keyboard for zeros) |
| CH + / - | TV view channel (antenna), otherwise scroll |
| Arrows / OK | Move between links / open |

## Good to know

- Links that would open a new window open in the same page.
- The TV plays one picture at a time, so TV view steps aside while a website video plays.
- Ads written straight into a page can flash briefly before they are removed.
- Bookmarks and history are stored unencrypted on the TV in `/media/developer/aning-browser/state.json`. Bookmark icons are loaded from Google's favicon service.

## Build

Python 3 only, no webOS CLI needed:

```sh
python3 scripts/build_ipk.py      # the browser
python3 scripts/build_tv_ipk.py   # the TV view window
```

## License

MIT, see [LICENSE](LICENSE).
