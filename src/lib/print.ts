/** พิมพ์เฉพาะ element ที่กำหนด ด้วยขนาดกระดาษที่ต้องการ */
export async function printElement(el: HTMLElement, paper: '58' | '80' | 'A4') {
  await document.fonts.ready
  const root = document.getElementById('print-root')!
  root.replaceChildren(el.cloneNode(true))
  await Promise.all([...root.querySelectorAll('img')].map((i) => i.decode().catch(() => {})))
  const style = document.createElement('style')
  if (paper === 'A4') style.textContent = '@page { size: A4; margin: 10mm; }'
  else {
    const heightMm = Math.ceil((el.offsetHeight * 25.4) / 96) + 8
    style.textContent = `@page { size: ${paper}mm ${Math.max(heightMm, Number(paper) + 1)}mm; margin: 0; } @media print { #print-root > * { margin: 0 auto !important; box-shadow: none !important; } }`
  }
  document.head.appendChild(style)
  document.body.classList.add('printing-sheet')
  const done = () => {
    document.body.classList.remove('printing-sheet')
    style.remove()
    root.replaceChildren()
    window.removeEventListener('afterprint', done)
  }
  window.addEventListener('afterprint', done)
  window.print()
}
