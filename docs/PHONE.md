# The game on a phone

Most players hold a phone, and the game shall feel like an app there. This page says what the browsers can do, what the game makes of it, and how that is tested. Read on 27 December 2026, with Safari 27.3 and Chrome 159 out.

## What works where

| | iPhone | Android | Inside WeChat, KakaoTalk and other apps |
|---|---|---|---|
| **Whole screen for a page** | No, up to 27.3. The iPad can, but a finger that moves down ends it ([MDN][fs]) | Yes, for a press. Chrome ends it when the player goes to another app and with every fresh page ([source][fs-chrome]) | Only if the app allows it: [Android][fs-android], [iPhone][fs-wk] (off at first). KakaoTalk on Android: reported for a video only ([report][kakao-fs]). WeChat says nothing |
| **An icon of its own** | Any site, since version 26, with nothing else to do ([WebKit][ios26]). The player does it: Share, then Add to Home Screen ([Apple][ios-steps]) | The browser asks, once the player has tapped and stayed for half a minute; the page can keep that question for later ([Chrome][install], [when][criteria]) | No. The player has to go to a browser first. WeChat's menu has "Open in Safari" ([list][wechat]). KakaoTalk has an address for it, but it "is not officially supported and can end at any time" ([staff][kakao-open]), so we do not use it |
| **Bars of the game with an icon** | None. The status bar takes the colour of the page. `black-translucent` is given up and must go ([WebKit][statusbar]) | None. The status bar takes `theme-color` ([Chrome][theme]) | |
| **Picture at the start** | A file for each screen. In version 27 it may not ask for the height ([bug][splash-height]), and none that a script has made is taken ([bug][splash-data]) | Made from the name, the icon and `background_color` ([Chrome][splash]). A dark one is only in the [specification][dark] | |
| **Zoom with two fingers** | `user-scalable=no` is ignored ([WebKit][zoom]). `touch-action` works ([source][pinch]) | `touch-action` works | The iPhone obeys `user-scalable=no` here ([Apple][limits]); `touch-action` works too |
| **Zoom of the browser itself** | Page Zoom, in the menu of the page ([Apple][zoom-ios]). The page has a narrower window then, as on a computer | Zoom, in the settings under Accessibility and in the menu ([Chrome][zoom-chrome]) | |
| **Zoom with two taps** | Off at `width=device-width` ([WebKit][taps]), and with it the wait of 350 ms | Off at `width=device-width` ([Chrome][taps-chrome]) | the same |
| **Pull to refresh, rubber band** | `overscroll-behavior: none` on the root, also where nothing scrolls, since 16.4 ([Apple][over-ios]) | the same ([Chrome][over]). Sideways it takes the swipe back from the trackpad of a computer, so it stands there under a finger only. A box that scrolls and keeps a pull to the side to itself (`contain`) never asks the root, and then Chromium goes back a page (measured, with touch on a computer). So our lists, our sheets and the close view keep only what goes up and down | the same |
| **Click of a finger** | Only while the finger is alone on the glass ([standard][click]) | the same, measured in Chromium | the same |
| **Swipe from the edge** | Goes back, unless the page refuses the first touch ([test][edge]) | Belongs to the system | |
| **Marking words, menu of a long press** | `-webkit-user-select` (without the prefix only from 27.3), `-webkit-touch-callout` ([MDN][select]) | `user-select`, and the event `contextmenu`. What cannot be marked is not searched for either; else Chrome does that after one tap on a word ([Chrome][tap-search]) | the same |
| **Screen stays on** | Yes; with an icon since 18.4 ([WebKit][wake]) | Yes | If the app allows it |
| **Progress** | The icon has a store of its own. The sign-in is copied into it, since 17.2 ([Apple][cookies]). Safari deletes what the scripts of a site have kept after seven days without a visit; the icon does not ([WebKit][seven]). The sign-in is a cookie of the server and stays | One store for the browser and the icon | A store of the app |
| **Larger words of the system** | `font: -apple-system-body` has their size ([WebKit][body]) | `env(preferred-text-scale)`, since Chrome 138 ([MDN][textscale]) | On Android all words grow by themselves and nothing round them does, unless the page has the tag `text-scale`, since 146 ([Chrome][textscale-tag], [source][textscale-source]). WeChat has a size of its own ([list][wechat]) |

## What the game does

**Whole screen** (`src/ui/app/screen.ts`). The settings have one line. It is a switch where a page can ask; on an iPhone or iPad it opens the two steps, with Safari's own words and signs; inside another app it leads to a browser; without bars it is not there. Where Android can also give an icon, a second line asks the question that the browser has sent. On a phone the pause has the act in the place of printing, and it does the same as that line. The head of the game has none: it is full at 320 px. The game offers it once, under a finished board, and never again. The wish stays: when Chrome has ended the whole screen by itself, the next press brings it back; when the player has ended it, it stays ended. A press counts once ([standard][fs-press]), and sharing needs it too: so what was pressed comes first.

**The icon.** Most windows inside an app leave out the name of Safari, but NAVER, Daum, Google and some others carry it, so `device.ts` knows them by their own ([list][names]). The account has the boards, so nothing stays behind. Only an older iPhone does not take the sign-in along, and another browser never does: so the steps say that the game may ask for it once more. Whoever has not signed in yet, and still has boards from the time before an account was needed, reads there that they stay behind, and can sign in first. In a new icon, and in Safari after a week away, the sign-in is there and the rest of the store is not. So on an iPhone the game asks the server who is there, for a second at most, before it asks the player (`account/gate.ts`). It begins where it was left within a day (`left.ts`), with the dial under it. A page without a mark on top shows a way back in the first place. On the long pages, History and About, the marks stay in sight while one reads, or that way would be gone with the first flick. The arrow of a lesson leads back to the board that has named it, and there the hint stands open again at the step that was being read. A new release comes with a change of page, so between two boards (`router.ts`), and not in full screen. An iPhone lays out the first picture as high as the whole screen and corrects that a moment later ([bug][first]), so the game waits for it, at most 0.4 s.

**A calm finger** (`src/styles/touch.css`, `src/ui/app/touch.ts`). Only these two decide, and a test looks for rules anywhere else. A finger pans; it does not zoom, mark words, search for them, open menus or lift links. Fields and the sources of the history can be marked and copied. The mouse keeps all that it has on any page. Three facts of WebKit made the rules what they are: a box that scrolls forgets the `touch-action` around it ([source][scroller]); `pan-x pan-y` stops two fingers and lets two taps through, `manipulation` the other way round ([source][pairs]); and two taps are off only while the page has the width of the phone ([source][doubletap]).

**Two hands.** Two thumbs play at once, and a hand that holds the phone lies on it. So `touch.ts` makes the click of a finger that has company. The keys and the tools of a board answer as soon as the next finger comes, and by then the finger on the board has chosen its cell (`board/pointer.ts`): each digit goes where it was meant to go. With a digit in the hand two thumbs can take turns on the board as well, on boards of every size: each cell gets it, also when the next thumb comes before the last one has gone, and however many presses follow each other like that. On larger boards, where a finger first looks for its cell, a finger that has company writes when it lifts. One that was there first and stays longer than 0.4 s is a hand that rests, and writes nothing. Two fingers that move apart press nothing.

**A clumsy thumb.** A thumb is wide, slow and sometimes hasty, and nobody shall lose a digit by that.

- *It rolls* while it presses. Up to 10 px that is a press, here as in the browsers themselves. This one number is `ROLL` of `motion/press.ts`, and everything that can be dragged as well goes by it: the ring, a switch, the steps back, a board.
- *It means one cell.* A cell that it taps again to make sure, taps twice, rests on, or rolls out of stays chosen, and no other with it. The mouse is exact: its second press lets a cell go, and its double click chooses all cells of the kind.
- *It is slow.* A key that is held down writes its digit, once. A phone makes no click of a long press, so the digit comes after 0.4 s, while the thumb is still there.
- *It is hasty.* The second of two quick taps would press whatever has come up under it meanwhile: a key of the board that has just opened, a switch in the sheet, the mark behind the page that is gone. So for half a second a place that was pressed takes presses only as long as the same thing stands there (`src/ui/app/twice.ts`); after a page that was slow to come, for a third of a second more. Nobody hears of such a tap, so no key lights up either. A control that the next page has again in its place, as the way to the next level does, has the attribute `data-same` and can be pressed as fast as one likes. One that becomes another act by the press, as `Compare`, which then says `Done`, is another control from then on. The way back counts once until the page before is there (`router.ts`).

**Whoever needs it larger.** "Zoom with two fingers" in the settings of the board gives the zoom back everywhere, over a sheet too, next to "Large digits". Whoever moves two fingers apart while it is off is told once on each device, in a short notice, where that switch is (`src/ui/app/spread.ts`). Both fingers have to come together and move away from each other: two thumbs that play and a hand that lies on the phone ask for nothing. No notice comes where a board has its close view or two fingers open it, nor over another notice; then the next time counts. Boards of 12 and 15 have the close view as a tool. The size of the words in the system enlarges the whole game (`public/theme.js`), up to where it is as narrow or as low as on a phone of 320 x 568, for which it is drawn. What is left of the wish goes to the small words alone, up to 16 px. Whoever has enlarged the page in the browser itself has a window that may be narrower than the 256 px of the game: there two fingers are always free. As long as a part of an enlarged page is out of sight, one finger moves it, and the ring turns again when all of it is seen. In a window lower than the dial, as when two apps share the screen, the ring turns to the side and the page scrolls up and down. The zoom of a computer is untouched.

**The screen stays on** (`src/ui/play/awake.ts`) while the clock of a board runs, until five minutes after the last touch.

**The edges and the thumb.** No word stands under the bar of the phone or beside its camera. What is used most stands low. Signing out, starting a board again and playing a finished one once more ask first; the question before signing out says at once what would be lost. A red button is never pressed by the second of two quick taps, wherever it stands, or it would delete everything before the question is read. Two copies of a board come up by themselves, and take no press in their first half second.

**An older iPad.** A tablet often stays on the system that it was sold with, so the game works from Safari 16.0 on. What came later may only be an ornament: without it a page changes at once, and nothing else is lost. Three things have broken this before, each without a word:

- *A missing function* stops the act that calls it. `checkVisibility()` came with 17.4, and until then no hub opened a board. `e2e/older.spec.ts` takes the younger functions away and plays without them.
- *A line whose width is a sum without a unit* is not drawn before 16.4: `calc(var(--share) * 10px)`, not `* 10`.
- *`round()` in another sum* gives nothing before 17.4, and *`color-mix()`* does not exist before 16.2. `tokens.css` says how both are told apart with `@supports`, and what stands there instead.

## What no test here can see

The tests move real fingers in Chromium, and in WebKit they read the rules at every point and send its events. There was no real iPhone and no WeChat. So look at these on one: the picture at the start, the page that was left, the colour of the status bar in dark mode, the swipe from the edge, two thumbs on a board, larger words of the system, and the sign-in in a new icon. A known fault of iOS cannot be cured from a page: after typing in a game with an icon a strip at the foot can stay empty until it is started again ([bug][keyboard]).

[fs]: https://developer.mozilla.org/en-US/docs/Web/API/Element/requestFullscreen#browser_compatibility
[fs-chrome]: https://github.com/chromium/chromium/blob/main/chrome/android/java/src/org/chromium/chrome/browser/fullscreen/FullscreenHtmlApiHandlerBase.java
[fs-android]: https://developer.android.com/reference/android/webkit/WebChromeClient#onShowCustomView(android.view.View,%20android.webkit.WebChromeClient.CustomViewCallback)
[fs-wk]: https://developer.apple.com/documentation/webkit/wkpreferences/iselementfullscreenenabled
[fs-press]: https://fullscreen.spec.whatwg.org/#dom-element-requestfullscreen
[kakao-fs]: https://devtalk.kakao.com/t/topic/143778
[kakao-open]: https://devtalk.kakao.com/t/topic/143574
[names]: https://github.com/faisalman/ua-parser-js/tree/master/test/data/ua/browser
[wechat]: https://web.archive.org/web/2024/https://developers.weixin.qq.com/doc/offiaccount/OA_Web_Apps/JS-SDK.html
[ios26]: https://webkit.org/blog/17333/webkit-features-in-safari-26-0/
[ios-steps]: https://support.apple.com/guide/iphone/open-as-web-app-iphea86e5236/ios
[install]: https://web.dev/articles/customize-install
[criteria]: https://web.dev/articles/install-criteria
[statusbar]: https://bugs.webkit.org/show_bug.cgi?id=317153#c2
[theme]: https://web.dev/learn/pwa/app-design
[splash]: https://web.dev/articles/add-manifest
[splash-height]: https://bugs.webkit.org/show_bug.cgi?id=326500
[splash-data]: https://bugs.webkit.org/show_bug.cgi?id=280262
[dark]: https://www.w3.org/TR/appmanifest/
[zoom]: https://webkit.org/blog/7367/new-interaction-behaviors-in-ios-10/
[pinch]: https://github.com/WebKit/WebKit/blob/main/Source/WebKit/UIProcess/ios/WKTouchActionGestureRecognizer.mm
[zoom-ios]: https://support.apple.com/guide/iphone/customize-your-safari-settings-iphb3100d149/ios
[zoom-chrome]: https://support.google.com/chrome/answer/96810?hl=en&co=GENIE.Platform%3DAndroid
[limits]: https://developer.apple.com/documentation/webkit/wkwebviewconfiguration/ignoresviewportscalelimits
[taps]: https://webkit.org/blog/5610/more-responsive-tapping-on-ios/
[taps-chrome]: https://developer.chrome.com/blog/300ms-tap-delay-gone-away
[over]: https://developer.chrome.com/blog/overscroll-behavior
[over-ios]: https://developer.apple.com/documentation/safari-release-notes/safari-16_4-release-notes
[click]: https://w3c.github.io/touch-events/#mouse-events
[edge]: https://pqina.nl/blog/blocking-navigation-gestures-on-ios-13-4/
[select]: https://developer.mozilla.org/en-US/docs/Web/CSS/Reference/Properties/user-select#browser_compatibility
[tap-search]: https://developer.chrome.com/blog/tap-to-search
[wake]: https://bugs.webkit.org/show_bug.cgi?id=254545
[cookies]: https://developer.apple.com/documentation/safari-release-notes/safari-17_2-release-notes
[seven]: https://webkit.org/blog/10218/full-third-party-cookie-blocking-and-more/
[body]: https://webkit.org/blog/3709/using-the-system-font-in-web-content/
[textscale]: https://developer.mozilla.org/en-US/docs/Web/CSS/Reference/Values/env
[textscale-tag]: https://chromestatus.com/feature/5112244702674944
[textscale-source]: https://github.com/chromium/chromium/blob/main/third_party/blink/renderer/core/css/document_style_environment_variables.cc
[first]: https://bugs.webkit.org/show_bug.cgi?id=337534
[scroller]: https://github.com/WebKit/WebKit/blob/main/Source/WebCore/style/StyleAdjuster.cpp
[pairs]: https://github.com/WebKit/WebKit/blob/main/Source/WebCore/platform/TouchAction.h
[doubletap]: https://github.com/WebKit/WebKit/blob/main/Source/WebKit/UIProcess/API/ios/WKWebViewIOS.mm
[keyboard]: https://bugs.webkit.org/show_bug.cgi?id=322900
