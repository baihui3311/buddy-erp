// 打印工具：body class 切换打印模式，afterprint 后清理
export function printSheet() {
  document.body.classList.add('printing-sheet')
  const done = () => document.body.classList.remove('printing-sheet')
  window.addEventListener('afterprint', done, { once: true })
  window.print()
  // 兜底：某些浏览器不触发 afterprint
  setTimeout(done, 3000)
}

export function printList() {
  document.body.classList.remove('printing-sheet')
  document.body.classList.add('printing-list')
  const done = () => document.body.classList.remove('printing-list')
  window.addEventListener('afterprint', done, { once: true })
  window.print()
  setTimeout(done, 3000)
}
