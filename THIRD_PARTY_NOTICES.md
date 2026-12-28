# Third-party notices

AG_> Sudoku contains the following works of others. Everything else in the game, including all boards, was made for it.

SUDOKU and 数独 are registered trademarks of Nikoli Co., Ltd. in Japan. This game is not affiliated with Nikoli.

## Fonts

All three fonts are under the SIL Open Font License, Version 1.1. The licence texts lie beside the font files and are published with them.

| Font | Files | Copyright | Licence text |
|---|---|---|---|
| JetBrains Mono | `public/fonts/jetbrains-mono-*.woff2` | 2020 The JetBrains Mono Project Authors (https://github.com/JetBrains/JetBrainsMono) | `public/fonts/jetbrains-mono-license.txt` |
| Noto Sans SC, as "AG Han" | `public/fonts/ag-han*.woff2` | 2014-2021 Adobe (http://www.adobe.com/), with Reserved Font Name 'Source' | `public/fonts/noto-sans-license.txt` |
| Noto Sans KR, as "AG Hangul" | `public/fonts/ag-hangul*.woff2` | 2014-2021 Adobe (http://www.adobe.com/), with Reserved Font Name 'Source' | `public/fonts/noto-sans-license.txt` |

"AG Han" and "AG Hangul" are modified versions: `tools/make-fonts.mjs` keeps only the characters that the game uses and the weights 400 to 600, and gives them these names. The sources are the packages `@fontsource-variable/noto-sans-sc` and `@fontsource-variable/noto-sans-kr`.

`public/fonts/jetbrains-mono-digits.woff2` is a modified version of JetBrains Mono with the name "AG Digits". `tools/make-fonts.mjs` makes it from the file beside it: only the digits and a few signs, in the weight 600, each drawn by one outline.

## Code in the built game

| Work | Copyright | Licence |
|---|---|---|
| Vue 3, with its packages `@vue/runtime-dom`, `@vue/runtime-core`, `@vue/reactivity` and `@vue/shared` | (c) 2018-present, Yuxi (Evan) You | MIT |
| Vite: the small script that loads the parts of the game | (c) 2019-present, VoidZero Inc. and Vite contributors | MIT |
| @vitejs/plugin-vue: the small script that joins the parts of a component | (c) 2019-present, Yuxi (Evan) You and Vite contributors | MIT |

### The MIT License

Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the "Software"), to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.

## Services

The sign-in sheet loads the Turnstile check from `challenges.cloudflare.com`, only while the sheet is open. No code of it is part of the game.

The tools that build and test the game are named in `package.json`. They are not published with it.
