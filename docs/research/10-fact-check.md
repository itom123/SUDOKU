# 10. Adversarial fact-check of reports 01, 02 and 03

Checked on 27 December 2026. I tried to break every dated claim, name, spelling, attribution and number that could reach the public site.

**How.** The web search tool was down (expired key), so I fetched pages, scans and open catalogues directly: newspaper photographs from 1891, 1892, 1894, 1895 and 1959, the Annals of King Sejong, the Seoul National University library, Crossref, OpenAlex, OEIS, the federation's page for every year, and Wikipedia in five languages as raw text. I recomputed every printed square and puzzle with my own programs.

**Marks.** CONFIRMED: a primary or independent source agrees. CORRECTED: print the wording given here instead. LEGEND: say "legend". UNVERIFIED: do not print as fact. FALSE: do not print.

**Result in one line.** The three reports are mostly sound. Eleven statements must change (section 1), one fact that all three reports missed belongs on the site and five open points are settled (section 2), and the best ladder is Ladder A of report 03 with three names, one anchor and six ranks changed (section 5).

---

## 1. Must change before anything is printed

| # | Where | It says | What the evidence says | Print this |
|---|---|---|---|---|
| 1 | 03, level 3 and its chapter line | "Iraq, about 983. An encyclopedia records squares from 3x3 to 9x9" | 981 or 983 is the date of a *witness* who named the authors, not of the book. Scholars place the encyclopedia between the 9th and the mid-10th century ([Stanford Encyclopedia](https://plato.stanford.edu/entries/ikhwan-al-safa/)). The orders are disputed too: 3 to 9 in [Wikipedia](https://en.wikipedia.org/wiki/Magic_square), "5 and 6" in [Swaney](https://web.archive.org/web/20060101030615/http://www.ismaili.net/mirrors/Ikhwan_08/magic_squares.html) | Change the anchor to Abu'l-Wafa al-Buzjani, who lived in Baghdad from 959 until he died in 998 ([Wikipedia](https://en.wikipedia.org/wiki/Abu_al-Wafa%27_al-Buzjani)) and wrote a treatise on magic squares ([MacTutor, reference to Sesiano's edition](https://mathshistory.st-andrews.ac.uk/Biographies/Abul-Wafa/)). "Baghdad, 10th century" |
| 2 | 01, 3.10 (following Andersen) | Martin Gardner coined "Euler's spoilers" | The New York Times printed the nickname on 26 April 1959: "now known among their colleagues as 'Euler's spoilers'". Gardner's column came in November 1959 ([scan, part 1](http://www.cecm.sfu.ca/organics/papers/lam/paper/html/NYTimes1.gif), [part 2](http://www.cecm.sfu.ca/organics/papers/lam/paper/html/NYTimesF.gif)) | "Their colleagues called them Euler's spoilers" |
| 3 | 03, ladder B level 10; also Wikipedia and MacTutor | Parker found the 10x10 pair "in a one-hour computer search" | In the same 1959 interview Parker said that a big research computer had spent more than 100 hours on one case of size ten without an answer. He solved it "in thirteen days" with a method taken from Bose and Shrikhande | Say nothing about a computer, or: "a computer had searched for 100 hours without an answer" |
| 4 | 01, table in 3.11 | "*Le Siècle*, no. 5129" and "*La France*, no. 3879" | These are the numbers of the *puzzles*, not of the newspapers. The same columns print the solutions of puzzles 5115 and 3865 ([scans, pp. 1 to 2](http://www.multimagie.com/SupplAncetresSudoku.pdf)) | "Problem no. 5129", "Problem no. 3879" |
| 5 | 01, 3.2 | In 1433 Gyeongju printed and presented 100 *volumes* (권) of Yang Hui | The Annals say 1백 건, one hundred *copies*, presented by the governor of Gyeongsang Province on day 25 of month 8, and shared among three offices, one of them the Hall of Worthies ([Annals, search result](https://sillok.history.go.kr/search/searchResultList.do?topSearchWord=%EC%96%91%ED%9C%98%EC%82%B0%EB%B2%95)) | "In 1433 a Korean governor presented King Sejong with 100 new copies" |
| 6 | Boyer and Wikipedia, quoted in 01 | The 1895 puzzle has one solution under its author's rules | False. I read the printed text: nine of each digit; rows, columns and the two diagonals give one total; and the square must stay magic when a row or column is moved to the other end. My exhaustive search finds **7** answers. Exactly one has every digit once per row and column. Report 01 is right, Boyer is not | "Solved as a sudoku it has two answers" (true, recomputed) |
| 7 | 03 "do not print 1700"; `src/data/levels.ts` prints "1700" as fact | Date of *Gusuryak* | Sources truly disagree. 1700: [Kyujanggak library, Seoul National University](http://kyudb.snu.ac.kr/contents/content_detail.do?code=A00074&a_code=A01&b_code=B02&c_code=C24&num=74) (its page also names the wrong king, so it is not beyond doubt). 1710 to 1715: [Korean Wikipedia, citing the Encyclopedia of Korean Culture](https://ko.wikipedia.org/wiki/구수략). 1715 to 1718: Ree, in [MacTutor](https://mathshistory.st-andrews.ac.uk/Biographies/Choi_Seok-jeong/) | Year field "c. 1700". Text: "written by 1715", "more than sixty years before Euler" |
| 8 | Korean sources and MacTutor | Choi was the first in the world | False as worded. Lih's own abstract says orthogonal Latin squares "have been known to predate Euler in Europe" ([OpenAlex record](https://api.openalex.org/works/doi:10.4169/002557010x494805)); Sauveur printed some in 1710 ([Andersen](https://vbn.aau.dk/ws/portalfiles/portal/13649565/R-2007-32.pdf)) | "More than sixty years before Euler" |
| 9 | 01, level 2 and 3.4 | Khajuraho as a 10th-century square | The *temple* is of about 950 to 970. The *square* is dated 12th century by Hayashi and Datta ([Wikipedia](https://en.wikipedia.org/wiki/Magic_square)), "11th or 12th" by Swaney | "On a tenth-century temple; the square was cut there by the 12th century" |
| 10 | `src/data/levels.ts`, level 12 | "Hexadeca" for 15x15 | Greek *hexadeca-* means **sixteen**. Fifteen is *pentadeca-*. Every visitor who knows the word would see the mistake | "Fifteen" |
| 11 | `src/data/levels.ts`, levels 1, 7, 10, 11 | 낙서 alone; 数字拼图; "2005" for Decadoku and Dodeka | 낙서 alone reads as "doodle". 数字拼图 means "number jigsaw". No source gives 2005 for either board | 낙서(洛書); Number Place; no year that is not in this file |

---

## 2. New and settled

**New: two complete sudoku grids with their boxes drawn, printed in Paris on 1 May 1894.** The photograph is on page 1 of [Boyer's solutions file](http://www.multimagie.com/SupplAncetresSudokuSolutions.pdf); report 01 used that file but did not mention it. *Les Tablettes du Chercheur*, no. 1535, "Solution du problème des 81 officiers": a 9x9 grid, the 3x3 boxes ruled in thick lines, two digits in each cell. I copied it and tested it. Both layers are valid sudoku grids, 1 to 9 once in every row, column and box and on both long diagonals, and all 81 pairs differ.

```text
FIRST DIGITS   753186429 618942375 294537861 861294537 429753186 375618942 942375618 537861294 186429753
SECOND DIGITS  213798654 546132987 879465321 465321879 798654213 132987546 987546132 321879465 654213798
```

- It is the missing link of the ladder: Paris took Euler's officers, made them 81, and ruled the boxes. It joins level 7 to level 8.
- It changes one claim of report 01: *La France* 1895 is the closest known *puzzle*, but a full sudoku grid with boxes had been printed fourteen months earlier.
- Safe wording: "On 1 May 1894 a Paris magazine answered a puzzle about 81 officers with two complete sudoku grids, boxes and all." I did not see the wording of the question, so do not write that the magazine stated the box rule, and do not write "the first".
- Both layers are legal hidden solution grids for the stage generator, next to the five in report 01.

**Settled: open points of the three reports**

1. **12 November 2004 is CONFIRMED by The Times itself.** The paper's page of 13 November 2004 opens with: "Sir, Su Doku puzzles (T2 and leading article, November 12) should carry a warning. It's not even day one and already I've missed my stop on the Tube", signed Ian Payn ([The Times](https://www.thetimes.com/sport/football/article/deep-in-thought-l2wwrwqqw9k), page description). So the first puzzle ran in the T2 section.
2. **The number of 12x12 grids with 3x4 boxes is known.** 81,171,437,193,104,932,746,936,103,027,318,645,818,654,720,000. Announced on 14 April 2006 by "kjellfp" (Kjell Fredrik Pettersen) and "PatmaxDaddy" (Silver, per Wikipedia) after 2,568 hours of computing on up to nine computers ([forum post](http://forum.enjoysudoku.com/post25773.html)). My check: the published prime factors multiply to exactly this number. It also stands in [Wikipedia, version of 5 December 2019](https://en.wikipedia.org/w/index.php?title=Mathematics_of_sudoku&oldid=929331373), which notes that no second method has confirmed it. Say "counted in 2006".
3. **The number of 15x15 grids with 3x5 boxes is not known.** The only figure is an estimate of 3.5086 x 10^84, posted on 5 January 2006 ([forum post](http://forum.enjoysudoku.com/post17768.html)). This gives level 12 a true last line.
4. **"Monthly Nikolist, April 1984" does rest on a Nikoli source.** Japanese Wikipedia cites Nikoli's own book 『鍜治真起の足あと』, p. 50 ([数独](https://ja.wikipedia.org/wiki/数独)). Korean Wikipedia names a different Nikoli magazine, so print "In April 1984 Nikoli printed it" and leave the magazine out.
5. **The Miracle Sudoku positions are right.** 1 in row 5, column 3 and 2 in row 6, column 7 give exactly one solution (my program). It is still Mitchell Lee's puzzle: do not use it as a stage.

---

## 3. Claim by claim

### 3.1 Before Sudoku

| Claim | Verdict | Safe to print |
|---|---|---|
| Yu the Great and the turtle | LEGEND. The version with "numbers up to nine" on the shell is in the old commentary on the *Documents* 尚書正義 ([quoted here](https://ko.wikipedia.org/wiki/하도낙서)) | "Legend says a turtle carried nine numbers out of the River Luo." |
| Board of 173 BCE from Fuyang | CONFIRMED with care. The tomb was sealed about **165 BCE**; the numbers on its round disc follow the Lo Shu, the oldest known case ([Shuanggudui, citing Shaughnessy and Kalinowski](https://en.wikipedia.org/wiki/Shuanggudui)). 173 BCE is the date Chinese sources give the board itself ([九宫图](https://zh.wikipedia.org/wiki/九宫图)) | "A diviner's board, buried about 165 BCE, already holds the pattern." |
| Only one 3x3 square | CONFIRMED, recomputed: 8 forms, all turns and mirrors of one | "Apart from turning and mirroring there is only one." |
| Varahamihira's perfume square, about 550 | CONFIRMED. Recomputed: rows, columns, all diagonals and all 2x2 blocks give 18. Study: [Hayashi, Historia Mathematica 14, 1987](https://doi.org/10.1016/0315-0860(87)90019-x) | "India, about 550. Any row, column or diagonal mixes a perfume of 18 parts." |
| Oldest Arabic treatises on building magic squares: 10th century | CONFIRMED ([Oaks, Aestimatio](https://doi.org/10.33137/aestimatio.v2i2.39089)); the name *wafq al-a'dad*, "harmonious disposition of the numbers" ([Wikipedia](https://en.wikipedia.org/wiki/Magic_square)) | "The Arabic name for them means harmony of the numbers." |
| Yang Hui, 1275, squares of order 3 to 10, the 9x9 called 九九圖 | CONFIRMED ([MacTutor](https://mathshistory.st-andrews.ac.uk/Biographies/Yang_Hui/), [杨辉算法](https://zh.wikipedia.org/wiki/杨辉算法)). Recomputed: total 369, each 3x3 box is itself magic. He claimed no originality, so never write "invented" | "Yang Hui drew squares of every order from three to ten." |
| Dürer 1514, total 34, year in the last row | CONFIRMED, recomputed | As is |
| "First magic square printed in Europe" | UNVERIFIED as a superlative. MacTutor even says "first to be seen in Europe", but 14th-century Florence already had a 9x9 ([Wikipedia](https://en.wikipedia.org/wiki/Magic_square)) | "One of the first printed in Europe" |
| Ozanam's card puzzle | Sources disagree: 1694 (MacTutor), 1723 (Andersen, note 7), 1725 (Wikipedia, citing Knuth). He died in 1718 | "In a book of the 1720s that carries Jacques Ozanam's name" |
| Euler, 8 March 1779, printed 1782 | CONFIRMED ([Euler Archive](https://web.archive.org/web/20190131081001/http://eulerarchive.maa.org/pages/E530.html), [E530](https://scholarlycommons.pacific.edu/euler-works/530/)) | "Read to the St Petersburg Academy on 8 March 1779, printed in 1782." |
| Catherine the Great set the problem | LEGEND ("folklore", [Wikipedia](https://en.wikipedia.org/wiki/Mutually_orthogonal_Latin_squares)) | Leave out |
| Tarry's proof, 1900 to 1901 | CONFIRMED ([MacTutor](https://mathshistory.st-andrews.ac.uk/Biographies/Tarry/)) | "In 1901 Gaston Tarry proved it impossible." |
| *La Revue des Jeux*, 21 August 1891, "sans le moindre tâtonnement" | CONFIRMED on the scan, p. 487, six givens. "First known" is Boyer's own label | "The first known 9x9 puzzle grid with 3x3 boxes" |
| *Le Siècle*, 19 November 1892, Coccoz | CONFIRMED on the scan. Recomputed: it splits into two valid sudoku grids | See section 1, row 4 |
| *La France*, Saturday 6 July 1895, "Carré magique diabolique, par M. B. Meyniel" | CONFIRMED on the scan. "Meyni**er**" is wrong; the M. stands for Monsieur. No boxes are drawn. The answer of 21 July 1895 and the line "Aucune solution juste ne nous est parvenue" are on the scan too | "Its answer holds 1 to 9 once in every row, column and box, though the paper drew no boxes." |
| Kirkman's fifteen, 1850 | CONFIRMED ([MacTutor](https://mathshistory.st-andrews.ac.uk/Biographies/Kirkman/)) | As is |
| Behrens, 1956, "gerechte" | CONFIRMED ([Bailey, Cameron, Connelly](https://web.archive.org/web/20201218132423/http://www.maths.qmul.ac.uk/~pjc/preprints/sudoku.pdf)) | As is |
| Bose and Shrikhande, May 1959; Bose, Chakravarti and Knuth, 1960 | CONFIRMED by Crossref records ([1959](https://doi.org/10.1073/pnas.45.5.734), [1960](https://doi.org/10.1080/00401706.1960.10489916)) | As is |
| Choi's squares re-dealt give two sudoku grids; his nine rows are Meyniel's nine rows | CONFIRMED by my own program. It is our discovery, so say so | "With its rows re-dealt, his square is a valid sudoku." |

### 3.2 Sudoku

| Claim | Verdict | Safe to print |
|---|---|---|
| Dell, May 1979, issue 16, page 6 | CONFIRMED ([Pegg](http://www.mathpuzzle.com/MAA/41-Sudoku%20Variations/mathgames_09_05_05.html)). Dell's own editor would only say that 1979 is the oldest copy in the archive ([Observer](https://www.theguardian.com/media/2005/may/15/pressandpublishing.usnews)) | "The first known one" |
| Howard Garns, 2 March 1905 to 6 October 1989, aged 74 | CONFIRMED by a second source, the cemetery's foundation ([Crown Hill](https://crownhillhf.org/howard-s-garns-inventor-of-sudoku/)). Authorship stays an inference by Will Shortz | "Almost certainly Howard Garns" |
| The covered drawing board, before 1967 | UNVERIFIED. One magazine; and Crown Hill says he developed the puzzle in 1979 | "A colleague remembered ..." |
| Name: 数字は独身に限る, 1984 | CONFIRMED by [Nikoli](https://www.nikoli.co.jp/en/puzzles/sudoku/): "limited to only a single (unmarried) one" | "The digits must be single, as in unmarried." |
| "Called Sudoku since 1984" | CORRECTED. First on a book of 1 April 1988, official from 1 March 1992 ([ja](https://ja.wikipedia.org/wiki/数独)). Nikoli's own company page folds it all into 1984 | "Later shortened to Sudoku" |
| "From 1984 it became a sensation" (Observer) | FALSE. Nikoli: it "did not become popular immediately"; the hit came after the symmetry rule of 1986 | "After the rule of symmetry, in 1986, it became a big hit." |
| At most 32 givens | CONFIRMED as a Nikoli rule, without a year ([McGuire et al.](https://arxiv.org/html/1201.0749v2)) | Do not join it to 1986 |
| Maki Kaji as "founder" | CORRECTED: he started the magazine in 1980 with friends and founded the company in 1983 ([Nikoli](https://www.nikoli.co.jp/ja/company/)). Died 10 August 2021 aged 69: CONFIRMED | "Maki Kaji, who started Nikoli with friends" |
| Gould: Tokyo, March 1997; six years; Conway Daily Sun, September 2004 | CONFIRMED ([Observer](https://www.theguardian.com/media/2005/may/15/pressandpublishing.usnews), [Independent](https://www.independent.co.uk/news/uk/this-britain/the-rise-and-rise-of-sudoku-5336007.html)). Whether he had already retired in March 1997 is unclear | "a judge in Hong Kong" |
| Chalk hill, July 2005: 275 feet square, 1,905 solutions; pencils up 700 per cent | CONFIRMED as printed by the Independent; the pencil figure is "reported" | Keep "reported" |
| Killer Su Doku, The Times, 31 August 2005; Tetsuya Nishio 西尾徹也 | CONFIRMED ([Killer sudoku](https://en.wikipedia.org/wiki/Killer_sudoku)). English Wikipedia does mix him up with the animator 西尾鉄也 | Use 西尾徹也 |
| Lucca 2006: 85 players, 22 countries, Tylová 8th then 1st | CONFIRMED, recounted ([federation](https://worldpuzzle.org/championships/wsc-2006-lucca-italy)) | As is |
| All champions 2006 to 2026, both columns | CONFIRMED, every row, on the federation's page for each year ([index](https://worldpuzzle.org/championships/)) | As is |
| Sydney jury, June 2008 | CONFIRMED ([SMH](https://web.archive.org/web/20180815081227/https://www.smh.com.au/national/the-games-up-jurors-playing-sudoku-abort-trial-20080611-gdshd7.html)) | As is |
| 6,670,903,752,021,072,936,960 and 5,472,730,538 | CONFIRMED ([Jarvis](http://www.afjarvis.org.uk/sudoku/), [OEIS](https://oeis.org/A107739)). Ratios recomputed: 1 Latin square in 828,186; 1.2 million million grids per class | As is |
| 10x10, boxes 2x5: 1,903,816,047,972,624,930,994,913,280,000, and 4,743,933,602,050,718 different | CONFIRMED ([A291187](https://oeis.org/A291187), [A291188](https://oeis.org/A291188)) | As is |
| No 16-clue puzzle, 1 January 2012; 7.1 million core hours; 49,151 puzzles on 46,294 grids | CONFIRMED ([paper](https://arxiv.org/html/1201.0749v2), [Royle](https://web.archive.org/web/2013/http://school.maths.uwa.edu.au/~gordon/sudokumin.php)) | As is |
| Eppstein and Zhang, 7 July 2026, a grid that needs 18 | CONFIRMED ([arXiv](https://arxiv.org/abs/2607.05728)) | Not "the first such grid" |
| AI Escargot 2006; Mirror 2010; June 2012 | CONFIRMED. Recomputed: 23, 23 and 21 givens, one solution each | Text only |

---

## 4. puzzle.army, checked against its own words

Source: https://puzzle.army/sudoku-history/ (read in full).

1. "When Nikoli introduced the puzzle in Japan in 1984 and gave it the name sudoku, it also refined the house style with symmetrical clues": three events in one. Printed 1984, symmetry 1986, short name official 1988 to 1992.
2. Lucca 2006 came "complete with national teams": there was no team title until Prague 2007.
3. "In 2012 a research team ... used an exhaustive computer search": computed January to December 2011, announced 1 January 2012, published 2014.
4. "The response was immediate": overstated. One rival followed within days (report 02), but the front-page rush came in May 2005, six months after The Times.
5. "Within a year a quiet Japanese pastime": the puzzle is American, and Dell never stopped printing Number Place.
6. "As enthusiasm grew, so did the grids": the reverse. Nikoli printed a 25x25 in July 2000.
7. The variants as a "creative burst" after the craze: diagonal Number Place dates from the early 1990s, Greater Than from 1999 (Pegg).
8. Garns's "name appeared only quietly in the magazine": it never stood beside the puzzle, only in the list of contributors.
9. Euler's Latin squares given as the root: Latin squares were on amulets from perhaps the year 1000 (Andersen), and Choi paired two before Euler.
10. AI Escargot promoted as "one of the hardest": Inkala claimed *the* hardest, in November 2006 ([SudokuWiki](https://www.sudokuwiki.org/Escargot)).
11. It names no date for The Times, no Conway Daily Sun, no Maki Kaji, and cites no source.

---

## 5. The ladder

### 5.1 Why this one

- **Strict date order from level 1 to level 12**, no exception. Ladder A of report 03 has that; the spine of report 01 also has it but ends in 1978, so a Sudoku game would never reach Sudoku.
- **Eleven places, twelve chapters**: China, India, Iraq, China, Germany, Korea, Russia, France, United States, Japan, Britain, and the board in front of the player.
- **The big boards are tied to their size.** 10x10: ten must become a single sign, A. 12x12: the 12th of November, on level 11. 15x15: the Lo Shu total, and F means 15.
- Changed names: **Nine Nines** for Down & Across (Yang Hui's own title for his 9x9; the old name sounds like a crossword). **Dokushin** for Single Digits (the real word of 1984, the same two characters 獨身 in Chinese and Korean, and it does not promise an easy level). **36인의 장교** for 36명의 장교 (the form Korean Wikipedia uses for this problem).

### 5.2 Names and ranks

| L | Board | English | 中文 | 한국어 | Year field | Place |
|---|---|---|---|---|---|---|
| 1 | 9x9 | Lo Shu | 洛书 | 낙서(洛書) | before 165 BCE | China |
| 2 | 9x9 | Perfume Square | 香方 † | 향료 방진 † | c. 550 | India |
| 3 | 9x9 | Harmony | 数之和 † | 숫자의 조화 † | 10th century | Baghdad |
| 4 | 9x9 | Nine Nines | 九九图 | 구구도 † | 1275 | China |
| 5 | 9x9 | Melencolia | 丢勒 1514 | 멜랑콜리아 | 1514 | Germany |
| 6 | 9x9 | Gusuryak | 九数略 | 구수략 | c. 1700 | Joseon Korea |
| 7 | 9x9 | 36 Officers | 三十六军官 | 36인의 장교 | 1779 | St Petersburg |
| 8 | 9x9 | Diabolique | 恶魔幻方 | 악마의 마방진 † | 1895 | Paris |
| 9 | 9x9 | Number Place | Number Place | 넘버 플레이스 | 1979 | United States |
| 10 | 10x10 | Dokushin | 独身 | 독신 | 1984 | Japan |
| 11 | 12x12 | 12 November | 11月12日 | 11월 12일 | 2004 | London |
| 12 | 15x15 | Fifteen | 十五 | 보름 | now | here |

† my reading or report 03's, no established form found. Every name is 14 cells wide or less.

| L | Rank EN | 中文 | 한국어 | Group |
|---|---|---|---|---|
| 1 | Medium | 中等 | 보통 | start |
| 2 | Tricky | 较难 | 조금 어려움 | the puzzle is hard |
| 3 | Hard | 困难 | 어려움 | |
| 4 | Very Hard | 高难 | 매우 어려움 | |
| 5 | Severe | 极难 | 극히 어려움 | |
| 6 | Specialist | 行家 | 숙련자 | the player is good |
| 7 | Expert | 专家 | 전문가 | |
| 8 | Virtuoso | 名家 | 명수 | |
| 9 | Candidate Master | 候选大师 | 마스터 후보 | the masters |
| 10 | Master | 大师 | 마스터 | |
| 11 | Senior Master | 高级大师 | 시니어 마스터 | |
| 12 | Grandmaster | 特级大师 | 그랜드마스터 | |

**Why these ranks can be read in order.** The groups are 1 + 4 + 3 + 4 in all three languages. Chinese repeats one character per group: 难 four times, 家 three times, 大师 four times. Korean repeats 어려움 four times and 마스터 four times. Two real rating systems prove the upper order: US Chess has Candidate Master 2000, Master 2200, Senior Master 2400 ([Chess title](https://en.wikipedia.org/wiki/Chess_title)); Codeforces has Specialist, Expert, Candidate Master, Master, Grandmaster ([Codeforces](https://en.wikipedia.org/wiki/Codeforces)). Virtuoso is placed by judgement.

Replaced from report 03: "Tough" (nobody can tell it from Hard), "Elite" (unclear against Expert and Virtuoso), 进阶 and 심화 (they name a stage of study, not a difficulty), 정예 (crack troops), 精英, 名手. Replaced from `levels.ts`: Fiendish (a Times book series), Diabolical (clashes with the level name Diabolique), Extreme below Master (sudoku.com puts it above, report 03), Grand, Sovereign, 악랄 ("vile"), 至尊 and 지존.

### 5.3 Chapter lines, corrected and ready to paste

```json
[
 {"level":1,"en":"China. Legend says a turtle carried nine numbers out of the River Luo. A diviner's board, buried about 165 BCE, already holds the pattern. Every line adds to 15.",
  "zh":"中国。相传神龟负九数出洛水。约公元前 165 年下葬的一件占盘上，已有同样的排布。横、竖、斜，每线之和都是十五。",
  "ko":"중국. 거북이 아홉 수를 지고 낙수에서 나왔다고 전한다. 기원전 165년 무렵 묻힌 점치는 판에 이미 그 배열이 있다. 어느 줄을 더해도 15다."},
 {"level":2,"en":"India, about 550. Varahamihira sets sixteen ingredients in a square. Mix any row, column or diagonal: a perfume of 18 parts.",
  "zh":"约 550 年，印度。一部典籍把十六味香料排成方阵。任取一行、一列或一条对角线，都合成十八份。",
  "ko":"550년 무렵, 인도. 한 책이 향료 열여섯 가지를 방진에 놓았다. 가로, 세로, 대각선 어느 줄을 섞어도 18이 된다."},
 {"level":3,"en":"Baghdad, 10th century. Abu'l-Wafa writes a treatise on building number squares. Their Arabic name means harmony of the numbers.",
  "zh":"10 世纪，巴格达。阿布·瓦法写下一部构造幻方的专著。幻方的阿拉伯语名字，意思是诸数相和。",
  "ko":"10세기, 바그다드. 아부 알와파가 마방진 만드는 법을 책으로 쓴다. 마방진의 아랍어 이름은 숫자의 조화라는 뜻이다."},
 {"level":4,"en":"China, 1275. Yang Hui draws squares of every order from three to ten. In his nine nines, nine small magic squares make one large one.",
  "zh":"1275 年，南宋。杨辉绘出三阶到十阶的方阵。九阶的一幅名为九九图：九个小幻方，合成一个大幻方。",
  "ko":"1275년, 남송. 양휘는 3차부터 10차까지 방진을 그렸다. 9차 방진의 이름은 구구도. 작은 마방진 아홉이 모여 큰 마방진 하나가 된다."},
 {"level":5,"en":"Germany, 1514. Dürer engraves a four by four square. Every line adds to 34, and the year stands in its last row.",
  "zh":"1514 年，德意志。丢勒在铜版上刻下四阶方阵。每线之和三十四，年份就在最后一行。",
  "ko":"1514년, 독일. 뒤러는 동판에 4×4 방진을 새겼다. 어느 줄을 더해도 34, 맨 아랫줄에는 연도가 들어 있다."},
 {"level":6,"en":"Joseon Korea, about 1700. Choi Seok-jeong, a chief minister, overlays two nine by nine squares. No digit repeats in a row or column, and no pair repeats at all. Euler is more than sixty years away.",
  "zh":"约 1700 年，朝鲜王朝。领议政崔锡鼎叠合两个九阶方阵：每行每列数字不重复，数对也无一重复。比欧拉早六十多年。",
  "ko":"1700년 무렵, 조선. 영의정 최석정이 9×9 방진 둘을 겹쳤다. 어느 행, 어느 열에도 같은 숫자가 없고, 같은 짝도 없다. 오일러보다 60여 년 앞선다."},
 {"level":7,"en":"St Petersburg, 8 March 1779. Euler asks for a square of 36 officers, six ranks from six regiments. No row or column may repeat either. He believes it impossible. In 1901 Gaston Tarry proves it.",
  "zh":"1779 年 3 月 8 日，圣彼得堡。六个团、六种军衔，三十六名军官能否排成行列都不重复的方阵？欧拉认为不能。1901 年，加斯顿·塔里证明了这一点。",
  "ko":"1779년 3월 8일, 상트페테르부르크. 여섯 연대, 여섯 계급의 장교 36인을 겹치지 않게 세울 수 있을까. 오일러는 불가능하다고 보았고, 1901년 가스통 타리가 증명했다."},
 {"level":8,"en":"Paris, 6 July 1895. La France prints a \"diabolical magic square\" by B. Meyniel. Its answer holds 1 to 9 once in every row, column and box, though the paper drew no boxes.",
  "zh":"1895 年 7 月 6 日，巴黎。La France 报刊出 B. Meyniel 的“恶魔幻方”。答案的每行、每列、每宫都是 1 到 9，只是报上没有画出宫。",
  "ko":"1895년 7월 6일, 파리. 신문 《라 프랑스》에 B. Meyniel의 '악마의 마방진'이 실린다. 답은 가로줄, 세로줄, 박스마다 1부터 9까지. 다만 신문은 박스를 그리지 않았다."},
 {"level":9,"en":"United States, May 1979. A Dell magazine prints Number Place, unsigned. Its author was almost certainly Howard Garns, a retired architect aged 74.",
  "zh":"1979 年 5 月，美国。戴尔的一本杂志刊出 Number Place，没有署名。作者几乎可以肯定是 74 岁的退休建筑师 Howard Garns。",
  "ko":"1979년 5월, 미국. 델의 잡지에 넘버 플레이스가 이름 없이 실린다. 만든 이는 74세의 은퇴한 건축가 하워드 간스가 거의 확실하다."},
 {"level":10,"en":"Japan, April 1984. Nikoli prints the puzzle as: the digits must be single. Its word is dokushin, unmarried. Here ten must be single too, so it is written A.",
  "zh":"1984 年 4 月，日本。Nikoli 刊出这道谜题，题名是：数字只限独身。在这里，十也必须独身，所以写作 A。",
  "ko":"1984년 4월, 일본. 니코리가 붙인 제목은 '숫자는 독신에 한한다'. 여기서는 10도 독신이어야 하므로 A라고 쓴다."},
 {"level":11,"en":"London, 12 November 2004. The Times prints its first Su Doku. The next day it prints a letter from a reader who has already missed his stop on the Tube.",
  "zh":"2004 年 11 月 12 日，伦敦。《泰晤士报》刊出第一道 Su Doku。次日的读者来信里，有人说自己已经坐过了站。",
  "ko":"2004년 11월 12일, 런던. 《더 타임스》가 첫 스도쿠를 싣는다. 이튿날 신문에는 벌써 내릴 역을 지나쳤다는 독자의 편지가 실린다."},
 {"level":12,"en":"Now. The first square added to 15. The last is 15 wide, and its last symbol, F, means 15. How many such grids exist is not known.",
  "zh":"此刻。第一个方阵，每线之和是十五。最后一个方阵，宽十五格，末位的 F 就是十五。这样的盘面共有多少，至今未知。",
  "ko":"지금. 첫 방진은 어느 줄을 더해도 15였다. 마지막 방진은 너비가 15칸이고, 마지막 기호 F가 곧 15다. 이런 판이 모두 몇 개인지는 아직 알려지지 않았다."}
]
```

Level 7, English, 27 December: the first sentence is two now, because a narrow head of a level has room for one of four short lines. No fact has changed.

### 5.4 Good names left over (stages, achievements, daily puzzles)

The Eighty-One Officers (1894); The Missed Stop; Without the Slightest Guesswork (1891); The Rule of Symmetry (1986); Seventeen; Euler's Spoilers; From Eighth to First; Thirty-Four; No Correct Solution Has Reached Us.

---

## 6. Spellings to copy exactly

| Item | Right | Common mistake |
|---|---|---|
| Kaji's family name | 鍜治真起, first character U+935C | 鍛 U+935B |
| 1895 author | B. Meyniel | Meynier |
| 1895 title | Carré magique diabolique | |
| Euler's title | Recherches sur une nouvelle espèce de quarrés magiques | "carrés" |
| Dürer's title | Melencolia I | Melancholia |
| Choi | 최석정, 崔錫鼎, 崔锡鼎; book 구수략, 九數略, 九数略 | |
| Yang Hui | 楊輝, 杨辉, 양휘; 9x9: 九九圖, 九九图 | |
| Arabic name | wafq al-a'dad | |
| 2006 champion | Jana Tylová | |
| Killer Sudoku author | 西尾徹也 | 西尾鉄也, the animator |
| Lo Shu in Korean | 낙서(洛書) | 낙서 alone |

---

## 7. Still UNVERIFIED

1. The true year of *Gusuryak* (1700, 1710 to 1715, 1715 to 1718).
2. Which edition of Ozanam first had the card puzzle.
3. Nelder's 1977 note, Behrens's 1956 paper and Schellenberg's 1978 paper in the original. The zbMATH and full-text pages were closed to me.
4. The racehorse stories, the 32-given limit's year, trademark status outside Japan.
5. The pencil sales figure.
6. The wording of the 1894 question about the 81 officers. Boyer's full article (*Pour la Science*, June 2006, problem 4) has it; it is behind a paywall.
7. All forms marked †, the Korean and Chinese chapter lines, and the transliterations 阿布·瓦法, 加斯顿·塔里, 아부 알와파, 하워드 간스. One native Korean reader and one native Chinese reader should read section 5 before launch.
