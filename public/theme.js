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
