import { area } from '../area.ts'

/** The board, the pad and the strip of the close view have no visible words; this is what a screen reader says. */
export const board = area({
  en: {
    boardLabel: 'Sudoku board, {n} by {n}, boxes of {r} rows by {c} columns',
    cellGiven: 'given', cellEmpty: 'empty', cellClash: 'conflict', cellWrong: 'wrong', cellMarked: 'marked',
    cellNotes: 'notes {list}', cellCorner: 'corner notes {list}', cellCentre: 'centre notes {list}', cellPlace: 'row {row}, column {col}',
    padSigns: 'Symbols', padColours: 'Colours', padLeft: '{sign}, {n} left', padFull: '{sign}, complete',
    colourTeal: 'Teal', colourOrange: 'Orange', colourPurple: 'Purple', colourCoral: 'Coral',
    viewMove: 'Move the view', viewLeft: 'Left', viewUp: 'Up', viewDown: 'Down', viewRight: 'Right',
    viewNow: 'Rows {top} to {bottom}, columns {left} to {right}',
  },
  zh: {
    boardLabel: '数独盘面，{n} 乘 {n}，每宫 {r} 行 {c} 列',
    cellGiven: '已知数', cellEmpty: '空格', cellClash: '重复', cellWrong: '错误', cellMarked: '已标出',
    cellNotes: '候选数 {list}', cellCorner: '角落候选数 {list}', cellCentre: '中心候选数 {list}', cellPlace: '第{row}行第{col}列',
    padSigns: '数字键', padColours: '颜色', padLeft: '{sign}，还剩 {n} 个', padFull: '{sign}，已全部填完',
    colourTeal: '青绿色', colourOrange: '橙色', colourPurple: '紫色', colourCoral: '珊瑚色',
    viewMove: '移动视图', viewLeft: '向左', viewUp: '向上', viewDown: '向下', viewRight: '向右',
    viewNow: '第{top}至{bottom}行，第{left}至{right}列',
  },
  ko: {
    boardLabel: '스도쿠 판, {n} 곱하기 {n}, 박스는 {r}행 {c}열',
    cellGiven: '주어진 숫자', cellEmpty: '빈칸', cellClash: '중복', cellWrong: '틀림', cellMarked: '표시됨',
    cellNotes: '메모 {list}', cellCorner: '모서리 메모 {list}', cellCentre: '가운데 메모 {list}', cellPlace: '{row}행 {col}열',
    padSigns: '숫자 키', padColours: '색', padLeft: '{sign}, {n}개 남음', padFull: '{sign}, 모두 완료',
    colourTeal: '청록색', colourOrange: '주황색', colourPurple: '보라색', colourCoral: '산호색',
    viewMove: '화면 이동', viewLeft: '왼쪽으로', viewUp: '위로', viewDown: '아래로', viewRight: '오른쪽으로',
    viewNow: '{top}행부터 {bottom}행, {left}열부터 {right}열',
  },
})
