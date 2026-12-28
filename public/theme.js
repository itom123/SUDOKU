(function () {
  var kept = null
  try { kept = localStorage.getItem('theme') } catch (e) {}
  var dark = kept ? kept === 'dark' : matchMedia('(prefers-color-scheme: dark)').matches
  document.documentElement.classList.toggle('dark', dark)
  var bar = document.querySelector('meta[name="theme-color"]')
  if (bar) bar.setAttribute('content', dark ? '#000000' : '#ffffff')
  // What the first picture is (src/ui/app/First.vue): the ring, a page with a line of its own, or neither.
  var path = location.pathname
  document.documentElement.setAttribute('data-first', /^\/(daily(\/.*)?|lessons\/?)?$/.test(path) ? 'ring' : /^\/(level|play|lessons)\//.test(path) ? 'line' : '')
})()
// When a release has taken away the very first script of a page that was kept somewhere, load the page once more.
addEventListener('error', function (event) {
  var part = event.target
  if (!part || part.tagName !== 'SCRIPT' || part.type !== 'module') return
  try {
    if (sessionStorage.getItem('ag-sudoku:again')) return
    sessionStorage.setItem('ag-sudoku:again', '1')
  } catch (e) { return }
  location.reload()
}, true)
// The fonts of the large numbers and of the player's language are asked for before the first words are: these would stand in a font of the device until
// then. The language is the one that src/i18n/index.ts finds. tools/make-fonts.mjs writes the last line.
;(function (fonts) {
  var kept = null
  try { kept = localStorage.getItem('ag-sudoku:locale') } catch (e) {}
  var found = /^(en|zh|ko)$/.exec(kept) || /(?:^|,)(en|zh|ko)/i.exec(navigator.languages)
  fonts[found ? found[1].toLowerCase() : 'en'].forEach(function (href) {
    var link = document.createElement('link')
    link.rel = 'preload'; link.as = 'font'; link.type = 'font/woff2'; link.crossOrigin = ''; link.href = href
    document.head.appendChild(link)
  })
})({ en: ['/fonts/jetbrains-mono-digits.woff2?db43eb56'], zh: ['/fonts/ag-han-names.woff2?a7ed8217', '/fonts/ag-han.woff2?6d542c61', '/fonts/jetbrains-mono-digits.woff2?db43eb56'], ko: ['/fonts/ag-hangul-names.woff2?1e0a797b', '/fonts/ag-hangul.woff2?c67a8ea0', '/fonts/jetbrains-mono-digits.woff2?db43eb56'] })
