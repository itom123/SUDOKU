import { area } from '../area.ts'

export const common = area({
  en: {
    game: 'Sudoku', marks: 'Main places', markDaily: 'Daily', close: 'Close', cancel: 'Cancel', back: 'Back', done: 'Done', retry: 'Try again',
    language: 'Language', toHome: 'Home', skip: 'Skip to content',
    daily: 'Daily board', lessons: 'Lessons', history: 'History', record: 'Record', about: 'About', settings: 'Settings',
    missingTitle: 'Nothing here', missingAct: 'To the dial',
  },
  zh: {
    game: '数独', marks: '主要页面', markDaily: '每日', close: '关闭', cancel: '取消', back: '返回', done: '完成', retry: '重试',
    language: '语言', toHome: '首页', skip: '跳到正文',
    daily: '每日一题', lessons: '技巧', history: '历史', record: '战绩', about: '关于', settings: '设置',
    missingTitle: '这里什么也没有', missingAct: '回到首页',
  },
  ko: {
    game: '스도쿠', marks: '주요 화면', markDaily: '오늘의 판', close: '닫기', cancel: '취소', back: '뒤로', done: '완료', retry: '다시 시도',
    language: '언어', toHome: '홈', skip: '본문 바로가기',
    daily: '매일 한 판', lessons: '기법', history: '역사', record: '기록', about: '소개', settings: '설정',
    missingTitle: '찾는 페이지가 없습니다', missingAct: '홈으로 돌아가기',
  },
})
