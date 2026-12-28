// What has to be known before the first picture. It is a file of its own because the page allows no script in itself.
(function () {
  var root = document.documentElement, kept = null, left = null
  // A page of an older release that somebody still holds asks for this file too, and has not all of these tags. What stops here would take the last lines of this file along.
  var say = function (name, content) { var tag = document.querySelector('meta[name="' + name + '"]'); if (tag) tag.content = content }
  try { kept = localStorage.getItem('theme'); left = JSON.parse(localStorage.getItem('ag-sudoku:left')) } catch (e) {}
  var dark = kept ? kept === 'dark' : matchMedia('(prefers-color-scheme: dark)').matches
  root.classList.toggle('dark', dark)
  say('theme-color', dark ? '#000000' : '#ffffff')
  // The paper of a window whose styles are still on the way.
  say('color-scheme', dark ? 'dark' : 'light')
  // Whoever has asked his phone for larger words gets the whole game larger, as far as it has been drawn for smaller phones: 320 x 568.
  if (matchMedia('(pointer: coarse)').matches) {
    // In a window inside another app Android would enlarge our words, and nothing round them. This tells it that we see to that ourselves (Chrome 146).
    if (/Android/.test(navigator.userAgent)) document.head.appendChild(Object.assign(document.createElement('meta'), { name: 'text-scale', content: 'scale' }))
    var probe = document.createElement('i')
    probe.style.font = '-apple-system-body' // 17 px on an iPhone, unless the player wants another size. No other phone knows it.
    var usual = probe.style.font ? 17 : 100
    if (usual === 100) probe.style.fontSize = 'calc(100px * env(preferred-text-scale, 1))'
    root.appendChild(probe)
    var wish = parseFloat(getComputedStyle(probe).fontSize) / usual, larger = Math.min(wish, Math.min(innerWidth, innerHeight) / 320, Math.max(innerWidth, innerHeight) / 568)
    root.removeChild(probe)
    if (larger > 1.02) {
      root.setAttribute('data-larger', larger.toFixed(3))
      say('viewport', 'initial-scale=' + larger.toFixed(3) + ', viewport-fit=cover')
    }
    // What the page has no room for goes to the small words alone, which follow this size up to 16 px (src/styles/tokens.css). An iPhone leaves it as it
    // is, and Android gives it the whole wish: then these words would be enlarged twice.
    if (wish > 1.02) root.style.fontSize = 16 * wish / Math.max(1, larger) + 'px'
  }
  // A game with an icon of its own goes on where it was left within a day (src/ui/app/left.ts). The dial lies under it, so that there is a way back.
  var installed = navigator.standalone === true || matchMedia('(display-mode: standalone)').matches
  if (installed && left && location.pathname === '/' && !history.state && history.length === 1 && Date.now() - left.at < 864e5) try {
    history.replaceState({ at: 0, y: 0 }, '', '/')
    history.pushState({ at: 1, y: left.y }, '', left.path)
  } catch (e) {}
  // What the first picture is (src/ui/app/First.vue): the ring, a page with a line of its own, or neither. An iPhone lays out the very first
  // one as high as its whole screen, and a moment later as high as the page (WebKit 337534): until then the ring would stand too low.
  var path = location.pathname, first = /^\/(daily(\/.*)?|lessons\/?)?$/.test(path) ? 'ring' : /^\/(level|play|lessons)\//.test(path) ? 'line' : ''
  var early = navigator.standalone === true && innerHeight === screen.height
  root.setAttribute('data-first', early && first === 'ring' ? '' : first)
  if (early) addEventListener('resize', function () { root.setAttribute('data-first', first) }, { once: true })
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
})({ en: ['/fonts/jetbrains-mono-digits.woff2?db43eb56'], zh: ['/fonts/ag-han-names.woff2?a7ed8217', '/fonts/ag-han.woff2?11e44d08', '/fonts/jetbrains-mono-digits.woff2?db43eb56'], ko: ['/fonts/ag-hangul-names.woff2?1e0a797b', '/fonts/ag-hangul.woff2?f6c02312', '/fonts/jetbrains-mono-digits.woff2?db43eb56'] })
