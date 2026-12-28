import { area } from '../area.ts'

export const campaign = area({
  en: {
    // The ring of the campaign, and what the hub says
    'home.ring': 'Campaign, 144 boards in 12 levels', 'home.of': 'of {n}',
    'hub.play': 'Play', 'hub.continue': 'Continue', 'hub.again': 'Play again', 'hub.closed': 'Closed', 'hub.new': 'new', 'hub.best': 'best {time}',
    'hub.level': 'Finish one more board of level {before}, or solve {first}|Finish {n} more boards of level {before}, or solve {first}', 'hub.stage': 'Finish one more board of this level|Finish {n} more boards of this level',
    'state.locked': 'closed', 'state.open': 'not started', 'state.started': 'in progress', 'state.done': 'done with help', 'state.clean': 'done without help',
    // Before the title of a closed board, for ears. It ends as a sentence does before the next one.
    'halt.closed': '{id}, closed. ',
    // A level
    'level.name': 'Level {n}', 'level.beside': 'Levels beside this one', 'level.asks': 'Techniques of this level', 'level.start': 'Play {id}', 'level.goOn': 'Continue {id}',
    // The daily boards: which of a day's twelve the player gets, and why
    'days.played': 'day played|days played', 'days.opens': 'opens {day}', 'days.none': 'No board', 'days.today': 'Back to today', 'days.offline': 'no connection',
    'days.level': 'Level {n}', 'days.fits': 'for you', 'days.start': 'to start', 'days.fixed': 'fixed', 'days.chosen': 'chosen', 'days.begun': 'begun', 'days.done': 'played', 'days.easier': 'Easier', 'days.harder': 'Harder',
    'days.up': 'one level up|{n} levels up', 'days.down': 'a little easier today',
    // Their archive, day by day and month by month
    'days.archive': 'Archive', 'days.now': 'today', 'days.left': 'not played', 'days.of': 'of {n} day|of {n} days', 'days.open': 'Open', 'days.toPlay': 'one day to play|{n} days to play', 'days.full': 'all played', 'days.spoken': '{n} of {all} days played',
    // How long until something
    'time.hours': '{h} h {m} min', 'time.minutes': '{m} min',
    // A board of one's own
    'own.title': 'Open a board', 'own.signs': 'The signs of the board', 'own.format': 'Type or paste 81, 100, 144 or 225 signs. A dot or a zero is an empty cell.', 'own.given': 'given|givens', 'own.of': 'of {n}',
    'own.count': '{n} sign, but a board has 81, 100, 144 or 225|{n} signs, but a board has 81, 100, 144 or 225', 'own.sign': 'A {n} × {n} board has no {sign}', 'own.twice.row': '{sign} stands twice in row {at}', 'own.twice.col': '{sign} stands twice in column {at}', 'own.twice.box': '{sign} stands twice in box {at}',
    'own.none': 'This board has no solution', 'own.many': 'This board has more than one solution', 'own.full': 'This board is already solved', 'own.hard': 'This board could not be checked in time', 'own.good': 'one solution',
  },
  zh: {
    'home.ring': '闯关：12 关，共 144 题', 'home.of': '共 {n} 题',
    'hub.play': '开始', 'hub.continue': '继续', 'hub.again': '再玩一次', 'hub.closed': '未解锁', 'hub.new': '新题', 'hub.best': '最快 {time}',
    'hub.level': '第 {before} 关再完成 {n} 题，或解出 {first}', 'hub.stage': '本关再完成 {n} 题',
    'state.locked': '未解锁', 'state.open': '未开始', 'state.started': '进行中', 'state.done': '已完成', 'state.clean': '独立完成',
    'halt.closed': '{id}，未解锁。',
    'level.name': '第 {n} 关', 'level.beside': '相邻关卡', 'level.asks': '本关用到的技巧', 'level.start': '开始 {id}', 'level.goOn': '继续 {id}',
    'days.played': '游玩天数', 'days.opens': '{day}开放', 'days.none': '没有题目', 'days.today': '回到今天', 'days.offline': '没有网络',
    'days.level': '难度 {n}', 'days.fits': '适合你', 'days.start': '起步', 'days.fixed': '已固定', 'days.chosen': '自选', 'days.begun': '进行中', 'days.done': '已完成', 'days.easier': '简单一点', 'days.harder': '难一点',
    'days.up': '难度升了 {n} 级', 'days.down': '今天轻松一点',
    'days.archive': '往期', 'days.now': '今天', 'days.left': '未完成', 'days.of': '共 {n} 天', 'days.open': '打开', 'days.toPlay': '还有 {n} 天未完成', 'days.full': '全部完成', 'days.spoken': '{all} 天中已完成 {n} 天',
    'time.hours': '{h} 小时 {m} 分钟', 'time.minutes': '{m} 分钟',
    'own.title': '导入题目', 'own.signs': '题目内容', 'own.format': '输入或粘贴 81、100、144 或 225 个字符，空白格用点或 0 表示。', 'own.given': '已知数', 'own.of': '共 {n} 格',
    'own.count': '现有 {n} 个字符，题目应为 81、100、144 或 225 个', 'own.sign': '{n} × {n} 的题目里不能有 {sign}', 'own.twice.row': '第 {at} 行有两个 {sign}', 'own.twice.col': '第 {at} 列有两个 {sign}', 'own.twice.box': '第 {at} 宫有两个 {sign}',
    'own.none': '这一题无解', 'own.many': '这一题不止一个解', 'own.full': '这一题已经填满', 'own.hard': '这一题验证超时', 'own.good': '唯一解',
  },
  ko: {
    'home.ring': '캠페인: 레벨 12개, 144판', 'home.of': '전체 {n}판',
    'hub.play': '시작', 'hub.continue': '이어하기', 'hub.again': '다시 하기', 'hub.closed': '잠김', 'hub.new': '새 판', 'hub.best': '최고 기록 {time}',
    'hub.level': '{first}을 풀거나 레벨\u00a0{before}에서 {n}판을 더 풀면 열립니다', 'hub.stage': '이 레벨에서 {n}판을 더 풀면 열립니다',
    'state.locked': '잠김', 'state.open': '시작 전', 'state.started': '진행 중', 'state.done': '도움 받아 완료', 'state.clean': '도움 없이 완료',
    'halt.closed': '{id}, 잠김. ',
    'level.name': '레벨 {n}', 'level.beside': '이웃 레벨', 'level.asks': '이 레벨에 필요한 기법', 'level.start': '{id} 시작', 'level.goOn': '{id} 이어하기',
    'days.played': '플레이한 날', 'days.opens': '{day}에 열립니다', 'days.none': '판 없음', 'days.today': '오늘로 돌아가기', 'days.offline': '인터넷 연결 없음',
    'days.level': '레벨 {n}', 'days.fits': '나에게 맞춤', 'days.start': '여기서 시작', 'days.fixed': '고정', 'days.chosen': '직접 선택', 'days.begun': '진행 중', 'days.done': '완료', 'days.easier': '더 쉽게', 'days.harder': '더 어렵게',
    'days.up': '{n}단계 올랐습니다', 'days.down': '오늘은 조금 쉽게',
    'days.archive': '지난 판', 'days.now': '오늘', 'days.left': '안 푼 날', 'days.of': '전체 {n}일', 'days.open': '열기', 'days.toPlay': '안 푼 날 {n}일', 'days.full': '모두 완료', 'days.spoken': '{all}일 중 {n}일 완료',
    'time.hours': '{h}시간 {m}분', 'time.minutes': '{m}분',
    'own.title': '판 불러오기', 'own.signs': '판 입력', 'own.format': '81, 100, 144 또는 225자를 입력하거나 붙여 넣으세요. 빈칸은 점이나 0입니다.', 'own.given': '주어진 숫자', 'own.of': '전체 {n}칸',
    'own.count': '판은 81, 100, 144, 225자인데 지금 {n}자입니다', 'own.sign': '{n}\u00a0×\u00a0{n} 판에는 {sign} 기호가 없습니다', 'own.twice.row': '{at}행에 같은 숫자가 두 번 있습니다: {sign}', 'own.twice.col': '{at}열에 같은 숫자가 두 번 있습니다: {sign}', 'own.twice.box': '{at}번 박스에 같은 숫자가 두 번 있습니다: {sign}',
    'own.none': '해답이 없는 판입니다', 'own.many': '해답이 둘 이상인 판입니다', 'own.full': '이미 다 채운 판입니다', 'own.hard': '시간 안에 확인하지 못했습니다', 'own.good': '해답이 하나인 판입니다',
  },
})
