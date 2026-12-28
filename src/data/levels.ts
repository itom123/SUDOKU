import type { Locale } from '../i18n/area.ts'

export type Three = Record<Locale, string>
export interface LevelText {
  level: number
  /** The name on the ring, and its rank. */
  name: Three
  rank: Three
  /** Year and place of the chapter, and its name in its own script where it has one. */
  year: Three
  place: Three
  /** The same in short, for a phone: beside its large number a line has room for eleven narrow or seven wide signs. */
  brief?: { year?: Three; place?: Three }
  own?: { text: string; lang: string }
  chapter: Three
  sources: readonly { label: string; url: string }[]
}

/**
 * The twelve levels are twelve chapters in the history of the number square, in the order of their dates.
 * Names, ranks and texts passed the check in docs/research/10-fact-check.md, section 5. Change none of them without a source.
 */
export const LEVEL_TEXTS: readonly LevelText[] = [
  {
    level: 1, name: { en: 'Lo Shu', zh: '洛书', ko: '낙서(洛書)' }, rank: { en: 'Medium', zh: '中等', ko: '보통' },
    year: { en: '165 BCE', zh: '前 165 年', ko: '기원전 165년' }, place: { en: 'China', zh: '中国', ko: '중국' }, own: { text: '洛書', lang: 'zh-Hant' },
    chapter: {
      en: 'China. Legend says a turtle carried nine numbers out of the River Luo. A diviner\'s board, buried about 165 BCE, already holds the pattern. Every line adds to 15.',
      zh: '中国。相传神龟负九数出洛水。约公元前 165 年随葬的一件占盘上，已有同样的排布。横、竖、斜，每线之和都是十五。',
      ko: '중국. 전설에 따르면 거북이가 아홉 수를 지고 낙수에서 나왔습니다. 기원전\u00a0165년 무렵 묻힌 점치는 판에 이미 그 배열이 있습니다. 어느 줄을 더해도 15입니다.',
    },
    sources: [{ label: 'Shuanggudui', url: 'https://en.wikipedia.org/wiki/Shuanggudui' }],
  },
  {
    level: 2, name: { en: 'Perfume Square', zh: '香方', ko: '향료 방진' }, rank: { en: 'Tricky', zh: '较难', ko: '조금 어려움' },
    year: { en: 'c. 550', zh: '约 550 年', ko: '550년 무렵' }, place: { en: 'India', zh: '印度', ko: '인도' },
    chapter: {
      en: 'India, about 550. Varahamihira sets sixteen ingredients in a square. Mix any row, column or diagonal: a perfume of 18 parts.',
      zh: '约 550 年，印度。一部典籍把十六味香料排成方阵。任取行、列或对角线，配出的香都是十八份。',
      ko: '550년 무렵, 인도. 바라하미히라는 향료 열여섯 가지를 방진으로 배열했습니다. 가로, 세로, 대각선 어느 줄을 섞어도 합이 18입니다.',
    },
    sources: [{ label: 'Hayashi, Historia Mathematica 14, 1987', url: 'https://doi.org/10.1016/0315-0860(87)90019-x' }],
  },
  {
    level: 3, name: { en: 'Harmony', zh: '数之和', ko: '숫자의 조화' }, rank: { en: 'Hard', zh: '困难', ko: '어려움' },
    year: { en: '10th century', zh: '10 世纪', ko: '10세기' }, place: { en: 'Baghdad', zh: '巴格达', ko: '바그다드' }, brief: { year: { en: '10th c.', zh: '10 世纪', ko: '10세기' } },
    chapter: {
      en: 'Baghdad, 10th century. Abu\'l-Wafa writes a treatise on building number squares. Their Arabic name means harmony of the numbers.',
      zh: '10 世纪，巴格达。阿布·瓦法写下一部构造幻方的专著。幻方的阿拉伯语名字，意思是诸数相和。',
      ko: '10세기, 바그다드. 아부 알와파가 마방진 만드는 법을 책으로 썼습니다. 마방진의 아랍어 이름은 숫자의 조화라는 뜻입니다.',
    },
    sources: [{ label: 'Oaks, Aestimatio 2', url: 'https://doi.org/10.33137/aestimatio.v2i2.39089' }],
  },
  {
    level: 4, name: { en: 'Nine Nines', zh: '九九图', ko: '구구도' }, rank: { en: 'Very Hard', zh: '高难', ko: '매우 어려움' },
    year: { en: '1275', zh: '1275', ko: '1275' }, place: { en: 'China', zh: '中国', ko: '중국' }, own: { text: '九九圖', lang: 'zh-Hant' },
    chapter: {
      en: 'China, 1275. Yang Hui draws squares of every order from three to ten. In his nine nines, nine small magic squares make one large one.',
      zh: '1275 年，南宋。杨辉绘出三阶到十阶的方阵。九阶的九九图，由九个小幻方合成一个大幻方。',
      ko: '1275년, 남송. 양휘는 3차부터 10차까지의 방진을 그렸습니다. 9차 방진의 이름은 구구도입니다. 작은 마방진 아홉이 모여 큰 마방진 하나가 됩니다.',
    },
    sources: [{ label: 'MacTutor, Yang Hui', url: 'https://mathshistory.st-andrews.ac.uk/Biographies/Yang_Hui/' }],
  },
  {
    level: 5, name: { en: 'Melencolia', zh: '丢勒 1514', ko: '멜랑콜리아' }, rank: { en: 'Severe', zh: '极难', ko: '극히 어려움' },
    year: { en: '1514', zh: '1514', ko: '1514' }, place: { en: 'Germany', zh: '德意志', ko: '독일' }, own: { text: 'Melencolia I', lang: 'la' },
    chapter: {
      en: 'Germany, 1514. Dürer engraves a four by four square. Every line adds to 34, and the year stands in its last row.',
      zh: '1514 年，德意志。丢勒在铜版上刻下四阶方阵。每线之和都是三十四，年份就在最后一行。',
      ko: '1514년, 독일. 뒤러는 동판에 4×4 방진을 새겼습니다. 어느 줄을 더해도 34이고, 맨 아랫줄에는 연도가 들어 있습니다.',
    },
    sources: [{ label: 'The Met, 43.106.1', url: 'https://www.metmuseum.org/art/collection/search/336228' }],
  },
  {
    level: 6, name: { en: 'Gusuryak', zh: '九数略', ko: '구수략' }, rank: { en: 'Specialist', zh: '行家', ko: '숙련자' },
    year: { en: 'c. 1700', zh: '约 1700 年', ko: '1700년 무렵' }, place: { en: 'Joseon Korea', zh: '朝鲜王朝', ko: '조선' }, brief: { place: { en: 'Korea', zh: '朝鲜王朝', ko: '조선' } }, own: { text: '九數略', lang: 'zh-Hant' },
    chapter: {
      en: 'Joseon Korea, about 1700. Choi Seok-jeong, a chief minister, overlays two nine by nine squares. No digit repeats in a row or column, and no pair repeats at all. Euler is more than sixty years away.',
      zh: '约 1700 年，朝鲜王朝。领议政崔锡鼎叠合两个九阶方阵：每行每列数字不重复，数对也无一重复。比欧拉早六十多年。',
      ko: '1700년 무렵, 조선. 영의정 최석정이 9×9 방진 둘을 겹쳤습니다. 어느 행, 어느 열에도 같은 숫자가 없고, 같은 짝도 없습니다. 오일러보다 60여\u00a0년 앞섭니다.',
    },
    sources: [{ label: 'Kyujanggak, Seoul National University', url: 'http://kyudb.snu.ac.kr/contents/content_detail.do?code=A00074&a_code=A01&b_code=B02&c_code=C24&num=74' }],
  },
  {
    level: 7, name: { en: '36 Officers', zh: '三十六军官', ko: '36인의 장교' }, rank: { en: 'Expert', zh: '专家', ko: '전문가' },
    year: { en: '1779', zh: '1779', ko: '1779' }, place: { en: 'St Petersburg', zh: '圣彼得堡', ko: '상트페테르부르크' }, brief: { place: { en: 'Petersburg', zh: '圣彼得堡', ko: '페테르부르크' } }, own: { text: 'Quarrés magiques', lang: 'fr' },
    chapter: {
      en: 'St Petersburg, 8 March 1779. Euler asks for a square of 36 officers, six ranks from six regiments. No row or column may repeat either. He believes it impossible. In 1901 Gaston Tarry proves it.',
      zh: '1779 年 3 月 8 日，圣彼得堡。六个团、六种军衔，三十六名军官能否排成行列都不重复的方阵？欧拉认为不能。1901 年，加斯顿·塔里证明了这一点。',
      ko: '1779년 3월 8일, 상트페테르부르크. 여섯 연대, 여섯 계급의 장교 36인을 겹치지 않게 세울 수 있을까요? 오일러는 불가능하다고 보았고, 1901년 가스통 타리가 증명했습니다.',
    },
    sources: [{ label: 'Euler, E530', url: 'https://scholarlycommons.pacific.edu/euler-works/530/' }, { label: 'MacTutor, Tarry', url: 'https://mathshistory.st-andrews.ac.uk/Biographies/Tarry/' }],
  },
  {
    level: 8, name: { en: 'Diabolique', zh: '恶魔幻方', ko: '악마의 마방진' }, rank: { en: 'Virtuoso', zh: '名家', ko: '명수' },
    year: { en: '1895', zh: '1895', ko: '1895' }, place: { en: 'Paris', zh: '巴黎', ko: '파리' }, own: { text: 'Carré magique diabolique', lang: 'fr' },
    chapter: {
      en: 'Paris, 6 July 1895. La France prints a "diabolical magic square" by B. Meyniel. Its answer holds 1 to 9 once in every row, column and box, though the paper drew no boxes.',
      zh: '1895 年 7 月 6 日，巴黎。报纸 La France 登出 B.\u00a0Meyniel 的“恶魔幻方”。答案的每行、每列、每宫都是 1 到 9，只是报上没有画宫线。',
      ko: '1895년 7월 6일, 파리. 신문 《라 프랑스》에 B.\u00a0Meyniel의 ‘악마의 마방진’이 실렸습니다. 답은 행, 열, 박스마다 1부터 9까지입니다. 다만 신문은 박스를 그리지 않았습니다.',
    },
    sources: [{ label: 'Boyer, multimagie.com', url: 'http://www.multimagie.com/English/SudokuAncestors.htm' }, { label: 'Scans of 1891 to 1895', url: 'http://www.multimagie.com/SupplAncetresSudoku.pdf' }],
  },
  {
    level: 9, name: { en: 'Number Place', zh: 'Number Place', ko: '넘버 플레이스' }, rank: { en: 'Candidate Master', zh: '候选大师', ko: '마스터 후보' },
    year: { en: '1979', zh: '1979', ko: '1979' }, place: { en: 'United States', zh: '美国', ko: '미국' }, own: { text: 'Number Place', lang: 'en' },
    chapter: {
      en: 'United States, May 1979. A Dell magazine prints Number Place, unsigned. Its author was almost certainly Howard Garns, a retired architect aged 74.',
      zh: '1979 年 5 月，美国。戴尔出版的一本谜题杂志刊出 Number Place，没有署名。几乎可以肯定，作者是 74 岁的退休建筑师 Howard Garns。',
      ko: '1979년 5월, 미국. 델의 퍼즐 잡지에 넘버 플레이스가 작가 이름 없이 실렸습니다. 74세의 은퇴한 건축가 하워드 간스의 작품이 거의 확실합니다.',
    },
    sources: [{ label: 'Pegg, 2005', url: 'http://www.mathpuzzle.com/MAA/41-Sudoku%20Variations/mathgames_09_05_05.html' }, { label: 'Crown Hill Foundation', url: 'https://crownhillhf.org/howard-s-garns-inventor-of-sudoku/' }],
  },
  {
    level: 10, name: { en: 'Dokushin', zh: '独身', ko: '독신' }, rank: { en: 'Master', zh: '大师', ko: '마스터' },
    year: { en: '1984', zh: '1984', ko: '1984' }, place: { en: 'Japan', zh: '日本', ko: '일본' }, own: { text: '数字は独身に限る', lang: 'ja' },
    chapter: {
      en: 'Japan, April 1984. Nikoli prints the puzzle as: the digits must be single. Its word is dokushin, unmarried. Here ten must be single too, so it is written A.',
      zh: '1984 年 4 月，日本。Nikoli 刊出这种谜题，题名“数字只限独身”。这里的十也必须独身，写作 A。',
      ko: '1984년 4월, 일본. 니코리가 붙인 제목은 ‘숫자는 독신에 한한다’였습니다. 여기서는 10도 독신이라 A라고 씁니다.',
    },
    sources: [{ label: 'Nikoli', url: 'https://www.nikoli.co.jp/en/puzzles/sudoku/' }],
  },
  {
    level: 11, name: { en: '12 November', zh: '11月12日', ko: '11월 12일' }, rank: { en: 'Senior Master', zh: '高级大师', ko: '시니어 마스터' },
    year: { en: '2004', zh: '2004', ko: '2004' }, place: { en: 'London', zh: '伦敦', ko: '런던' }, own: { text: 'Su Doku', lang: 'en' },
    chapter: {
      en: 'London, 12 November 2004. The Times prints its first Su Doku. The next day it prints a letter from a reader who has already missed his stop on the Tube.',
      zh: '2004 年 11 月 12 日，伦敦。《泰晤士报》首次刊出 Su\u00a0Doku。次日的来信里，就有读者说坐地铁坐过了站。',
      ko: '2004년 11월 12일, 런던. 《더 타임스》가 첫 스도쿠를 실었습니다. 이튿날 신문에는 벌써 내릴 역을 지나쳤다는 독자의 편지가 실렸습니다.',
    },
    sources: [{ label: 'The Observer, 15 May 2005', url: 'https://www.theguardian.com/media/2005/may/15/pressandpublishing.usnews' }],
  },
  {
    level: 12, name: { en: 'Fifteen', zh: '十五', ko: '보름' }, rank: { en: 'Grandmaster', zh: '特级大师', ko: '그랜드마스터' },
    year: { en: 'Now', zh: '此刻', ko: '지금' }, place: { en: 'Here', zh: '这里', ko: '여기' },
    chapter: {
      en: 'Now. The first square added to 15. The last is 15 wide, and its last symbol, F, means 15. How many such grids exist is not known.',
      zh: '此刻。第一个方阵，每线之和是十五。最后一个方阵，宽十五格，末位的 F 就是十五。这样的盘面共有多少，至今未知。',
      ko: '지금. 첫 방진은 어느 줄을 더해도 15였습니다. 마지막 방진은 너비가 15칸이고, 마지막 기호 F가 곧 15입니다. 이런 판이 모두 몇 개인지는 아직 알려지지 않았습니다.',
    },
    sources: [{ label: 'Estimate of 2006', url: 'http://forum.enjoysudoku.com/post17768.html' }],
  },
]
export const levelText = (n: number): LevelText => LEVEL_TEXTS[n - 1]!
