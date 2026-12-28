// Chinese and Korean look the same on every computer: the fonts are cut down to the characters that the game uses. And the digits that are
// drawn by their outline have a font in which each of them has only one.
//   node tools/make-fonts.mjs           writes public/fonts/ag-*.woff2 and jetbrains-mono-digits.woff2, src/styles/fonts.css and the last line of public/theme.js
//   node tools/make-fonts.mjs --check   fails when a text holds a character that no font has, or when that line is an old one. Needs Node only.
// The first call makes a Python environment with fontTools in scratch/make-fonts (PYTHON names another python).
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import fs from 'node:fs'
import { fileURLToPath } from 'node:url'
import zlib from 'node:zlib'
import ts from 'typescript'

process.chdir(fileURLToPath(new URL('..', import.meta.url)))
const FONTS = 'public/fonts', CSS = 'src/styles/fonts.css', TOKENS = 'src/styles/tokens.css', THEME = 'public/theme.js', DIGITS = 'jetbrains-mono-digits'
const NOTO = tongue => `node_modules/@fontsource-variable/noto-sans-${tongue}`
const WEIGHTS = [400, 600]

// ----- The texts of the game

/** Texts that only a reader of long passages meets: chapters, lessons, hints. Their characters stand in a file of their own. */
const isPassage = (file, text) => /^src\/(?:data\/|i18n\/words\/(?:learn|hints)\.)/.test(file) && text.includes('。')

/** All texts with their language; '' for what every player sees, such as a name in its own script. */
function readTexts() {
  const texts = []
  for (const name of fs.globSync(['src/**/*.{ts,vue,json}', 'index.html'])) {
    const file = name.replaceAll('\\', '/'), source = fs.readFileSync(file, 'utf8')
    const add = (tongue, text) => { if (/[^\0-\x7f]/.test(text)) texts.push({ tongue, text, passage: isPassage(file, text), file }) }
    if (file.endsWith('.ts')) {
      const visit = (node, tongue) => {
        if (ts.isPropertyAssignment(node) && ['en', 'zh', 'ko'].includes(node.name.text)) tongue = node.name.text
        if (ts.isObjectLiteralExpression(node) && node.properties.some(property => property.name?.text === 'lang')) tongue = ''
        if (ts.isStringLiteralLike(node) || ts.isTemplateHead(node) || ts.isTemplateMiddleOrTemplateTail(node)) add(tongue, node.text)
        ts.forEachChild(node, child => visit(child, tongue))
      }
      visit(ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true), '')
    } else if (file.endsWith('.json')) {
      const visit = (value, tongue) => {
        if (typeof value === 'string') add(tongue, value)
        else if (value && typeof value === 'object') for (const [key, inner] of Object.entries(value)) visit(inner, ['en', 'zh', 'ko'].includes(key) ? key : 'lang' in value ? '' : tongue)
      }
      visit(JSON.parse(source), '')
    } else add('', source.replace(/<!--.*?-->|\/\*.*?\*\/|(?<=\s)\/\/ .*?$/gms, ''))
  }
  // Browsers write the dates themselves.
  for (const [tongue, tag] of [['zh', 'zh-Hans'], ['ko', 'ko']])
    for (let month = 0; month < 12; month++) for (const style of ['full', 'long', 'medium', 'short']) for (const weekday of ['long', 'short', 'narrow']) {
      const day = new Date(2026, month, month * 2 + 1, month * 2)
      texts.push({ tongue, passage: false, file: 'Intl', text: new Intl.DateTimeFormat(tag, { dateStyle: style, timeStyle: 'short' }).format(day) + new Intl.DateTimeFormat(tag, { weekday }).format(day) })
    }
  return texts
}

// ----- What a font holds

/** The characters of a WOFF2 file. After the list of its tables follows one Brotli stream with all of them. */
function charactersOf(file) {
  const data = fs.readFileSync(file)
  let at = 48, start = 0, cmap
  const number = () => { for (let n = 0; ;) { const byte = data[at++]; n = n * 128 + (byte & 127); if (byte < 128) return n } }
  for (let left = data.readUInt16BE(12); left; left--) {
    const flags = data[at++], tag = flags & 63, shape = flags >> 6
    if (tag === 63) at += 4
    const plain = number(), size = (tag === 10 || tag === 11 ? shape !== 3 : shape !== 0) ? number() : plain // glyf and loca are packed unless they say no
    if (tag === 0) cmap = [start, start + size]
    start += size
  }
  const table = zlib.brotliDecompressSync(data.subarray(at, at + data.readUInt32BE(20))).subarray(...cmap)
  const parts = Array.from({ length: table.readUInt16BE(2) }, (_, i) => table.subarray(table.readUInt32BE(4 + i * 8 + 4)))
  const out = new Set(), wide = parts.find(part => part.readUInt16BE(0) === 12), short = parts.find(part => part.readUInt16BE(0) === 4)
  if (wide) for (let i = 0; i < wide.readUInt32BE(12); i++) for (let c = wide.readUInt32BE(16 + i * 12); c <= wide.readUInt32BE(20 + i * 12); c++) out.add(c)
  if (short) {
    const all = short.readUInt16BE(6), end = 14, first = end + all + 2, delta = first + all, offset = delta + all
    for (let i = 0; i < all; i += 2) for (let c = short.readUInt16BE(first + i); c <= short.readUInt16BE(end + i) && c < 0xffff; c++) {
      const far = short.readUInt16BE(offset + i)
      if (far ? short.readUInt16BE(offset + i + far + (c - short.readUInt16BE(first + i)) * 2) : (c + short.readUInt16BE(delta + i)) & 0xffff) out.add(c)
    }
  }
  return out
}

const readRange = range => new Set(range.split(',').flatMap(part => {
  const [from, to = from] = part.trim().replace(/^U\+/i, '').split('-').map(hex => parseInt(hex, 16))
  return Array.from({ length: to - from + 1 }, (_, i) => from + i)
}))
function writeRange(characters) {
  const runs = []
  for (const c of [...characters].sort((a, b) => a - b)) if (runs.at(-1)?.[1] === c - 1) runs.at(-1)[1] = c; else runs.push([c, c])
  return runs.map(([from, to]) => `U+${from.toString(16)}${to > from ? `-${to.toString(16)}` : ''}`).join(',')
}
/** The faces of a style sheet with the characters that they really give: declared, and in the file. */
const facesOf = css => (fs.existsSync(css) ? [...fs.readFileSync(css, 'utf8').matchAll(/@font-face \{(.*?)\}/gs)] : []).map(([, face]) => {
  const file = `public${/url\('([^'?]+)/.exec(face)[1]}`, range = readRange(/unicode-range:([^;]+)/.exec(face)[1])
  return { file, characters: fs.existsSync(file) ? charactersOf(file).intersection(range) : new Set() }
})

const show = characters => [...characters].map(c => String.fromCodePoint(c)).join('')
const isHangul = c => /\p{Script=Hangul}/u.test(String.fromCodePoint(c))
/** What JetBrains Mono has. */
const latin = facesOf(TOKENS).reduce((all, face) => all.union(face.characters), new Set())
/** The characters of some texts that it does not have. */
const wanted = texts => new Set(texts.flatMap(({ text }) => Array.from(text, sign => sign.codePointAt(0))).filter(c => c > 0x7f && !latin.has(c) && !/\p{C}|\p{Z}/u.test(String.fromCodePoint(c))))
const only = (characters, hangul) => new Set([...characters].filter(c => isHangul(c) === hangul))
/** Quotation marks. The Latin font has them too, narrow and all but alike; between Chinese signs they take a whole one, like every mark there. */
const QUOTES = new Set(Array.from('‘’“”', sign => sign.codePointAt(0)))
/** What a number that fills like a vessel can show (ui/micro/Gauge.vue): digits, their signs, and those that stand in for them while they change (ui/brand/glitchValue.ts). */
const NUMBERS = new Set(Array.from('0123456789-–:~!#%^', sign => sign.codePointAt(0)))

/** theme.js with the fonts that a page of each language needs for its first numbers and words: all but the long passages. Their addresses are those of the style sheet. */
function withFonts(theme) {
  const all = [...fs.readFileSync(CSS, 'utf8').matchAll(/\/fonts\/([a-z-]+?)(?:-\d+)?\.woff2\?\w+/g)], early = { en: [DIGITS], zh: [DIGITS, 'ag-han-names', 'ag-han'], ko: [DIGITS, 'ag-hangul-names', 'ag-hangul'] }
  const list = Object.entries(early).map(([tongue, names]) => `${tongue}: [${all.filter(([, name]) => names.includes(name)).map(([address]) => `'${address}'`).join(', ')}]`)
  return theme.replace(/\}\)\(\{.*\}\)\n$/, () => `})({ ${list.join(', ')} })\n`)
}

const texts = readTexts()

if (process.argv.includes('--check')) {
  const faces = facesOf(CSS), have = faces.reduce((all, face) => all.union(face.characters), new Set())
  const needed = wanted(texts).union(NUMBERS), missing = needed.difference(have), spare = have.difference(needed).difference(QUOTES)
  for (const c of missing) console.error(`${show([c])}  U+${c.toString(16)}  ${[...new Set(texts.filter(({ text }) => text.includes(show([c]))).map(({ file }) => file))].join(', ')}`)
  if (missing.size) { console.error(`${missing.size} characters are in no font. Run: node tools/make-fonts.mjs`); process.exit(1) }
  if (withFonts(fs.readFileSync(THEME, 'utf8')) !== fs.readFileSync(THEME, 'utf8')) { console.error(`${THEME} asks for other fonts than the style sheet. Run: node tools/make-fonts.mjs`); process.exit(1) }
  console.log(`All characters are there${spare.size ? `; ${spare.size} are no longer used` : ''}.`)
  process.exit()
}

// ----- Cutting

const python = (() => {
  const home = 'scratch/make-fonts', inside = `${home}/${process.platform === 'win32' ? 'Scripts/python.exe' : 'bin/python'}`
  if (!fs.existsSync(inside)) execFileSync(process.env.PYTHON ?? (process.platform === 'win32' ? 'python' : 'python3'), ['-m', 'venv', home], { stdio: 'inherit' })
  // What is there already is not fetched again.
  execFileSync(inside, ['-m', 'pip', 'install', '--disable-pip-version-check', '--quiet', 'fonttools==4.69.1', 'brotli==1.2.1', 'skia-pathops==0.9.2'], { stdio: 'inherit' })
  return inside
})()
const CUT = `
import cmath, json, math, sys
from fontTools import subset
from fontTools.pens.recordingPen import DecomposingRecordingPen
from fontTools.pens.ttGlyphPen import TTGlyphPen
from fontTools.ttLib import TTFont
from fontTools.ttLib.removeOverlaps import removeOverlaps
from fontTools.ttLib.scaleUpem import scale_upem
from fontTools.varLib.instancer import instantiateVariableFont

def read(job, features, tables):
    options = subset.Options(layout_features=features, hinting=False, notdef_outline=False, name_IDs=[0, 13, 14])
    options.drop_tables += ['BASE', 'GDEF', 'GSUB', 'HVAR', 'STAT', 'VVAR', 'gasp', 'prep', 'vhea', 'vmtx', *tables]
    font = TTFont(job['source'], recalcTimestamp=False)
    cutter = subset.Subsetter(options)
    cutter.populate(unicodes=job['characters'])
    cutter.subset(font)
    return font

# ----- One outline for each sign. A font draws a digit from parts that lie over each other, and whoever draws it by its outline alone sees them.
# A point is a complex number, so a quarter of a turn to the left is a product with 1j. A side is a line (from, to) or a curve (from, bend, to).
def outlines(glyphs, name):
    pen, all = DecomposingRecordingPen(glyphs), []
    glyphs[name].draw(pen)
    for act, points in pen.value:
        points = [complex(*point) for point in points]
        if act == 'moveTo': all.append([]); now = first = points[0]
        elif act == 'lineTo': all[-1].append((now, points[0])); now = points[0]
        elif act == 'qCurveTo':
            for i, bend in enumerate(points[:-1]):
                to = points[-1] if i == len(points) - 2 else (bend + points[i + 1]) / 2
                all[-1].append((now, bend, to)); now = to
        elif act == 'closePath' and now != first: all[-1].append((now, first))
    return all
def part(side, t, u):
    if len(side) == 2: return tuple((1 - v) * side[0] + v * side[1] for v in (t, u))
    return tuple((1 - v) * (1 - w) * side[0] + ((1 - v) * w + v * (1 - w)) * side[1] + v * w * side[2] for v, w in ((t, t), (t, u), (u, u)))
def way(side, t):
    far = side[1] - side[0] if len(side) == 2 else (1 - t) * (side[1] - side[0]) + t * (side[2] - side[1])
    return far / abs(far)
def turn(a, b): return math.degrees(cmath.phase(way(b, 0) / way(a, 1)))
def rounded(sides, wide):
    """Where the paper between two sides is narrower than the line that is drawn along them, both lines run into one, and that is a blot. So such a
    notch ends where it is as wide as the line, in a round. The paper lies to the left of an outline."""
    # The bottom of a notch can be a short side of its own.
    sides = [side for i, side in enumerate(sides) if abs(side[-1] - side[0]) > wide or min(turn(sides[i - 1], side), turn(side, sides[(i + 1) % len(sides)])) < 60]
    count = len(sides)
    begins, ends, rounds = [0] * count, [1] * count, {}
    for i, side in enumerate(sides):
        after = sides[(i + 1) % count]
        if turn(side, after) < 105: continue
        low, high = 0, 1
        for _ in range(40):
            t = (low + high) / 2
            middle = part(side, t, t)[0] + way(side, t) * 1j * wide / 2
            far, u = min((abs(part(after, n / 1000, n / 1000)[0] - middle), n / 1000) for n in range(1001))
            low, high = (t, high) if far > wide / 2 else (low, t)
        ends[i], begins[(i + 1) % count], rounds[i] = t, u, middle
    all = []
    for i, side in enumerate(sides):
        all.append(part(side, begins[i], ends[i]))
        if i not in rounds: continue
        middle, here, there = rounds[i], all[-1][-1] - rounds[i], part(sides[(i + 1) % count], begins[(i + 1) % count], 1)[0] - rounds[i]
        angle = cmath.phase(there / here) % (2 * math.pi)
        steps = math.ceil(angle / 1.1)
        for n in range(steps):
            a, b = (middle + here * cmath.rect(1, angle * k / steps) for k in (n, n + 1))
            all.append((a, middle + here * cmath.rect(1 / math.cos(angle / steps / 2), angle * (n + 0.5) / steps), b))
    return all
def outlined(job):
    font = instantiateVariableFont(read(job, [], ['GPOS']), {'wght': job['weights'][0]})
    removeOverlaps(font)
    glyphs = font.getGlyphSet()
    for name in font.getBestCmap().values():
        pen = TTGlyphPen(None)
        for sides in outlines(glyphs, name):
            sides = rounded(sides, job['line'])
            pen.moveTo((sides[0][0].real, sides[0][0].imag))
            for _, *points in sides: (pen.lineTo if len(points) == 1 else pen.qCurveTo)(*((point.real, point.imag) for point in points))
            pen.closePath()
        glyph = font['glyf'][name] = pen.glyph()
        glyph.recalcBounds(font['glyf'])
        font['hmtx'][name] = (font['hmtx'][name][0], glyph.xMin)
    return font

def cut(job):
    # With 'halt' browsers close the gap between two marks that stand side by side.
    font = instantiateVariableFont(read(job, ['halt'], []), {'wght': tuple(job['weights'])})
    scale_upem(font, 500)  # half the grid is still finer than any screen shows, and a seventh lighter
    font['fvar'].instances = []
    font['name'].setName('Weight', font['fvar'].axes[0].axisNameID, 3, 1, 0x409)
    return font

for job in json.load(sys.stdin):
    font = (outlined if 'line' in job else cut)(job)
    for number, text in {1: job['family'], 2: 'Regular', 4: job['family'], 6: job['family'].replace(' ', '')}.items():
        font['name'].setName(text, number, 3, 1, 0x409)
    font.flavor = 'woff2'
    font.save(job['file'])
`

/** All files of a font package: the whole font first, its slices after it. */
const sourcesOf = tongue => fs.readdirSync(`${NOTO(tongue)}/files`).filter(name => name.endsWith('.woff2'))
  .sort((a, b) => /-\d+\.woff2$/.test(a) - /-\d+\.woff2$/.test(b) || a.length - b.length || (a < b ? -1 : 1)).map(name => `${NOTO(tongue)}/files/${name}`)

const jobs = []
/** One file for each source that is needed; nearly always the whole font has everything. */
function plan(name, family, tongue, characters) {
  const left = new Set(characters)
  let count = 0
  for (const source of sourcesOf(tongue)) {
    if (!left.size) break
    const mine = left.intersection(charactersOf(source))
    if (!mine.size) continue
    mine.forEach(c => left.delete(c))
    jobs.push({ source, family, weights: WEIGHTS, characters: [...mine].sort((a, b) => a - b), file: `${FONTS}/${name}${count++ ? `-${count}` : ''}.woff2` })
  }
  if (left.size) throw new Error(`No font has ${show(left)}`)
}

const korean = texts.filter(({ tongue }) => tongue === 'ko'), chinese = texts.filter(({ tongue }) => tongue === 'zh')
// What players of every language meet is small and stands alone, so that nobody loads a whole font for a name in a menu.
const names = wanted(texts.filter(text => !korean.includes(text) && !chinese.includes(text))).union(only(wanted(korean), false)).union(only(wanted(chinese), true))
const early = wanted(chinese.filter(({ passage }) => !passage)).difference(names)
const late = wanted(chinese).difference(names).difference(early)
const hangul = wanted(korean).difference(names)
plan('ag-han-names', 'AG Han', 'sc', only(names, false))
plan('ag-han', 'AG Han', 'sc', early)
plan('ag-han-passages', 'AG Han', 'sc', late)
plan('ag-hangul-names', 'AG Hangul', 'kr', only(names, true))
plan('ag-hangul', 'AG Hangul', 'kr', hangul)
plan('ag-han-quotes', 'AG Han Quotes', 'sc', QUOTES)
// The line that Gauge.vue draws along them is 12 thousandths of their size.
jobs.push({ source: `${FONTS}/jetbrains-mono-latin.woff2`, family: 'AG Digits', weights: [600], line: 12, characters: [...NUMBERS].sort((a, b) => a - b), file: `${FONTS}/${DIGITS}.woff2` })

execFileSync(python, ['-c', CUT], { input: JSON.stringify(jobs), stdio: ['pipe', 'inherit', 'inherit'] })
for (const name of fs.readdirSync(FONTS)) if (/^ag-.*\.woff2$/.test(name) && !jobs.some(({ file }) => file.endsWith(`/${name}`))) fs.rmSync(`${FONTS}/${name}`)
fs.writeFileSync(CSS, `/* Written by tools/make-fonts.mjs. Run it again when texts have changed; do not edit this file. */
${jobs.map(({ file, family, weights, characters }) => `@font-face { font-family: '${family}'; src: url('${file.slice(6)}?${createHash('sha256').update(fs.readFileSync(file)).digest('hex').slice(0, 8)}') format('woff2'); font-weight: ${weights.join(' ')}; font-style: normal; font-display: swap;
  unicode-range: ${writeRange(characters)}; }`).join('\n')}
/* The space comes from the monospaced Latin font and is far too wide between Chinese and Korean words. */
:is(:lang(zh), :lang(ko)) { word-spacing: -0.25em; }
:lang(en) { word-spacing: normal; }
/* In Chinese the quotation marks come from the Chinese font, before the Latin one is asked. */
:lang(zh) { --ag-font: 'AG Han Quotes', 'JetBrains Mono', 'AG Han', 'AG Hangul', 'PingFang SC', 'Microsoft YaHei', 'Noto Sans CJK SC', ui-monospace, monospace; }
/* What a player has typed, such as a name, can hold any sign. One font of the device draws it, and not two fonts by turns. */
bdi, .typed { font-family: 'JetBrains Mono', 'PingFang SC', 'Microsoft YaHei', 'Apple SD Gothic Neo', 'Malgun Gothic', 'Noto Sans CJK SC', 'Noto Sans CJK KR', ui-monospace, monospace; }
`)
fs.writeFileSync(THEME, withFonts(fs.readFileSync(THEME, 'utf8')))
fs.copyFileSync(`${NOTO('sc')}/LICENSE`, `${FONTS}/noto-sans-license.txt`)

const size = file => fs.statSync(file).size / 1000
for (const { file, characters } of jobs) console.log(`${file.padEnd(40)} ${String(characters.length).padStart(5)} characters ${size(file).toFixed(1).padStart(7)} kB`)
const total = part => jobs.filter(({ file }) => part.test(file)).reduce((sum, { file }) => sum + size(file), 0).toFixed(0)
console.log(`Chinese ${total(/ag-han/)} kB, Korean ${total(/ag-hangul|names/)} kB, style sheet ${size(CSS).toFixed(1)} kB`)
