// Run this in the original game tab. No network request, no changes to the save.
;(() => {
  const read = (key) => JSON.parse(localStorage.getItem('liven.1.' + key) || 'null')
  const data = { format: 'liven.1', options: read('options'), lap: read('lap') }
  if (!data.options && !data.lap) {
    alert('Сохранение не найдено. Откройте исходную игру в том же браузере и профиле.')
    return
  }
  const link = document.createElement('a')
  link.href = URL.createObjectURL(new Blob([JSON.stringify(data)], { type: 'application/json' }))
  link.download = 'liven-1.json'
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 5000)
})()
