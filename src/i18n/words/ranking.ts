import { area } from '../area.ts'

export const ranking = area({
  en: {
    'rank.title': 'Ranking', 'rank.spans': 'Which runs count', 'rank.yesterday': 'Yesterday', 'rank.day': 'Today', 'rank.week': 'This week', 'rank.all': 'All time', 'rank.ends': 'ends {day}', 'rank.endsAt': 'ends {day} {time}', 'rank.open': 'still open',
    'rank.of': 'of {n}', 'rank.points': 'points', 'rank.score': '{n} point|{n} points', 'rank.onDevice': 'on this device', 'rank.toNext': 'to rank {n}', 'rank.lead': 'ahead', 'rank.boards': 'board|boards',
    // The ranking of a day: everybody has a board of his own level
    'rank.level': 'level {n}', 'rank.players': '{n} player|{n} players', 'rank.playersDay': '{n} player, at their own level|{n} players, each at their own level', 'rank.par': 'par {time}', 'rank.parOnly': 'par', 'rank.pars': '{n} × par',
    'rank.you': 'You', 'rank.nameless': 'Player', 'rank.unranked': 'not ranked yet', 'rank.first': 'Finish one board to be ranked',
    // A row, as it is spoken
    'rank.row': 'Rank {rank}, {name}, {score} points', 'rank.rowDay': 'in {time}', 'rank.rowNow': 'playing {board} now', 'rank.rowBoards': '{n} board|{n} boards',
    // When there is nothing to show, or no way to ask
    'rank.empty.yesterday': 'Nobody was ranked yesterday.', 'rank.empty.day': 'Nobody is ranked today yet.', 'rank.empty.week': 'Nobody is ranked this week yet.', 'rank.empty.all': 'Nobody is ranked yet.', 'rank.fromNow': 'Boards you finish from now on count.',
    'rank.offline': 'No connection. The ranking comes back by itself.', 'rank.offlineAt': 'No connection. As of {time}.', 'rank.failed': 'The ranking does not answer.',
    'rank.join': 'Join the ranking', 'rank.name': 'Add your name', 'rank.signIn': 'Sign in to compare', 'rank.play.day': 'Play today\'s board', 'rank.play.yesterday': 'Play yesterday\'s board',
    'rank.waiting': '{n} run waits to be sent|{n} runs wait to be sent',
    // The card of a player
    'rank.card': 'Rank {n}', 'rank.ring': 'The 144 boards of {name}', 'rank.slips': 'slips', 'rank.slipsHere': '{n} slip|{n} slips', 'rank.tempo': 'tempo', 'rank.strict': 'strict', 'rank.classic': 'classic', 'rank.guided': 'guided',
    'rank.compare': 'Compare', 'rank.ahead': 'boards ahead', 'rank.gone': 'This player is not in the ranking any more.', 'rank.onlyDays': 'Only ranked on daily boards so far.', 'rank.notDone': 'not finished',
    // Why a run does not count, or not here
    'rank.fault.fast': 'Not counted: this run was faster than a hand can write.', 'rank.fault.long': 'Not counted: this run has more than 3,000 entries.', 'rank.fault.closed': 'Not counted: the day of this board has not begun.', 'rank.fault.clock': 'Not counted: the day of this board has not begun. Please check the clock of this device.',
    'rank.fault.taken': 'Not counted: this run came from another account.', 'rank.fault.log': 'Not counted: the record of this run is damaged.', 'rank.late': 'The ranking of {day} is closed. Your board counts for you alone.',
  },
  zh: {
    'rank.title': '排行榜', 'rank.spans': '统计范围', 'rank.yesterday': '昨日', 'rank.day': '今日', 'rank.week': '本周', 'rank.all': '总榜', 'rank.ends': '{day}结算', 'rank.endsAt': '{day} {time} 结算', 'rank.open': '仍在进行',
    'rank.of': '/ {n} 人', 'rank.points': '分', 'rank.score': '{n} 分', 'rank.onDevice': '本机得分', 'rank.toNext': '距第 {n} 名', 'rank.lead': '领先第 2 名', 'rank.boards': '题',
    'rank.level': '难度 {n}', 'rank.players': '{n} 人', 'rank.playersDay': '{n} 人，难度匹配各自水平', 'rank.par': '标准用时 {time}', 'rank.parOnly': '标准用时', 'rank.pars': '{n} 倍',
    'rank.you': '你', 'rank.nameless': '玩家', 'rank.unranked': '尚未上榜', 'rank.first': '完成一题即可上榜',
    'rank.row': '第 {rank} 名，{name}，{score} 分', 'rank.rowDay': '用时 {time}', 'rank.rowNow': '正在玩 {board}', 'rank.rowBoards': '{n} 题',
    'rank.empty.yesterday': '昨天没有人上榜。', 'rank.empty.day': '今天还没有人上榜。', 'rank.empty.week': '本周还没有人上榜。', 'rank.empty.all': '还没有人上榜。', 'rank.fromNow': '从现在起完成的题目会计入排行榜。',
    'rank.offline': '没有网络连接，恢复后会自动显示。', 'rank.offlineAt': '没有网络连接，以下为 {time} 的排名。', 'rank.failed': '排行榜暂时无法加载。',
    'rank.join': '加入排行榜', 'rank.name': '添加名字', 'rank.signIn': '登录后参与排名', 'rank.play.day': '开始今日题目', 'rank.play.yesterday': '开始昨日题目',
    'rank.waiting': '{n} 局成绩等待上传',
    'rank.card': '第 {n} 名', 'rank.ring': '{name} 的 144 题', 'rank.slips': '每题失误', 'rank.slipsHere': '{n} 次失误', 'rank.tempo': '速度', 'rank.strict': '严格', 'rank.classic': '经典', 'rank.guided': '辅助',
    'rank.compare': '对比', 'rank.ahead': '领先题数', 'rank.gone': '这位玩家已不在排行榜上。', 'rank.onlyDays': '目前只参加每日排名。', 'rank.notDone': '未完成',
    'rank.fault.fast': '未计入排名：速度超出了手动填写的极限。', 'rank.fault.long': '未计入排名：本局操作超过 3,000 步。', 'rank.fault.closed': '未计入排名：这道题的日期还没到。', 'rank.fault.clock': '未计入排名：这道题的日期还没到。请检查这台设备的时间。',
    'rank.fault.taken': '未计入排名：这一局来自另一个账号。', 'rank.fault.log': '未计入排名：本局记录已损坏。', 'rank.late': '{day}的排名已经截止，这一题只计入你自己的记录。',
  },
  ko: {
    'rank.title': '랭킹', 'rank.spans': '집계 기간', 'rank.yesterday': '어제', 'rank.day': '오늘', 'rank.week': '이번 주', 'rank.all': '전체', 'rank.ends': '{day} 마감', 'rank.endsAt': '{day} {time} 마감', 'rank.open': '아직 진행 중',
    'rank.of': '/ {n}명', 'rank.points': '점', 'rank.score': '{n}점', 'rank.onDevice': '이 기기 점수', 'rank.toNext': '{n}위까지', 'rank.lead': '2위와의 차이', 'rank.boards': '판',
    'rank.level': '레벨 {n}', 'rank.players': '{n}명', 'rank.playersDay': '{n}명, 각자 실력에 맞는 레벨', 'rank.par': '기준 {time}', 'rank.parOnly': '기준 시간', 'rank.pars': '{n}배',
    'rank.you': '나', 'rank.nameless': '플레이어', 'rank.unranked': '아직 순위 없음', 'rank.first': '한 판을 끝내면 순위에 표시됩니다',
    'rank.row': '{rank}위, {name}, {score}점', 'rank.rowDay': '기록 {time}', 'rank.rowNow': '지금 {board} 플레이 중', 'rank.rowBoards': '{n}판',
    'rank.empty.yesterday': '어제는 순위에 오른 사람이 없습니다.', 'rank.empty.day': '오늘은 아직 순위에 오른 사람이 없습니다.', 'rank.empty.week': '이번 주에는 아직 순위에 오른 사람이 없습니다.', 'rank.empty.all': '아직 순위에 오른 사람이 없습니다.', 'rank.fromNow': '지금부터 끝내는 판이 랭킹에 집계됩니다.',
    'rank.offline': '인터넷에 연결되어 있지 않습니다. 연결되면 다시 표시됩니다.', 'rank.offlineAt': '오프라인입니다. {time} 기준 순위입니다.', 'rank.failed': '랭킹을 불러오지 못했습니다.',
    'rank.join': '랭킹 참여하기', 'rank.name': '이름 정하기', 'rank.signIn': '로그인하고 비교하기', 'rank.play.day': '오늘의 판 시작', 'rank.play.yesterday': '어제의 판 시작',
    'rank.waiting': '기록 {n}개 전송 대기 중',
    'rank.card': '{n}위', 'rank.ring': '{name}의 144판', 'rank.slips': '판당 실수', 'rank.slipsHere': '실수 {n}회', 'rank.tempo': '속도', 'rank.strict': '엄격', 'rank.classic': '클래식', 'rank.guided': '도움',
    'rank.compare': '비교', 'rank.ahead': '앞선 판 수', 'rank.gone': '더 이상 랭킹에 없는 플레이어입니다.', 'rank.onlyDays': '아직 하루 랭킹 기록만 있습니다.', 'rank.notDone': '미완료',
    'rank.fault.fast': '랭킹에 반영되지 않았습니다. 손으로 입력할 수 있는 속도보다 빠릅니다.', 'rank.fault.long': '랭킹에 반영되지 않았습니다. 입력이 3,000번을 넘었습니다.', 'rank.fault.closed': '랭킹에 반영되지 않았습니다. 아직 시작되지 않은 날짜의 판입니다.', 'rank.fault.clock': '랭킹에 반영되지 않았습니다. 아직 시작되지 않은 날짜의 판입니다. 이 기기의 시계를 확인해 주세요.',
    'rank.fault.taken': '랭킹에 반영되지 않았습니다. 다른 계정에서 보낸 기록입니다.', 'rank.fault.log': '랭킹에 반영되지 않았습니다. 플레이 기록이 손상되었습니다.', 'rank.late': '{day} 랭킹은 마감되었습니다. 이 판은 내 기록에만 남습니다.',
  },
})
