const paths = {
  logo: '<path fill="currentColor" stroke="none" d="M1 11 7 2h10l-6 9zm5 5L12 7h10l-6 9zm5 6 3-5h5l-3 5z"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  box: '<path d="m12 2 9 5v10l-9 5-9-5V7zm-9 5 9 5 9-5m-9 5v10M8 5l9 5"/>',
  shield: '<path d="M12 2 3 6v6q1 7 9 10 8-3 9-10V6zM8 12l3 3 5-6"/>',
  arrow: '<path d="M4 12h16m-7-7 7 7-7 7"/>',
  chevron: '<path d="m6 9 6 6 6-6"/>',
  activity: '<path d="M2 12h5l3-8 4 16 3-8h5"/>',
}

export const icon = name => `<svg class="icon" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${paths[name]}</svg>`

// Fixed geometry keeps the illustration identical when a saved report is reopened.
function trees(start, end, slope, base) {
  const shapes = []
  for (let x = start; x < end; x += 5) {
    const y = base + (x - start) * slope
    const size = (Math.sin(x * 53) + 1.5) * 0.19
    shapes.push(`<path transform="translate(${x} ${y}) scale(${size.toFixed(2)})" d="M0-100l-13 36 7-3-14 32 9-3-16 38h54L11-38l9 3L6-67l7 3z"/>`)
  }
  return shapes.join('')
}

export const landscape = `<svg class="landscape" viewBox="0 0 740 300" preserveAspectRatio="none" aria-hidden="true">
<defs>
  <linearGradient id="sky" x2="0" y2="1"><stop stop-color="#a6c2d6"/><stop offset=".46" stop-color="#ffcfaa"/><stop offset=".68" stop-color="#ffb473"/></linearGradient>
  <linearGradient id="lake" x2="0" y2="1"><stop stop-color="#ffd39e"/><stop offset="1" stop-color="#799fa9"/></linearGradient>
  <linearGradient id="fade"><stop stop-color="#fff3e2"/><stop offset="1" stop-color="#fff3e2" stop-opacity="0"/></linearGradient>
</defs>
<path fill="url(#sky)" d="M0 0h740v300H0z"/>
<circle cx="475" cy="150" r="114" fill="#ffe4bb" opacity=".22"/>
<circle cx="475" cy="150" r="82" fill="#ffdfac" opacity=".48"/>
<circle cx="475" cy="150" r="55" fill="#fff6cc"/>
<path fill="#fff4da" opacity=".65" d="M190 95h223q-47-5-66-4-12-16-40-8-24-29-68 2zM547 115h176l-46-7q-33-23-58 0z"/>
<path stroke="#354e62" stroke-width="2" fill="none" d="M318 47q8-1 12 5 4-7 13-8m8 19q6 0 9 4 3-5 9-6m211-24q7-1 11 4 3-6 11-6"/>
<path fill="#cc9380" d="M0 170 280 112l42 23 28-7 46 30 22-6 42 17 61-15 66-46 21 7 61-46 71 32v135H0z"/>
<path fill="#977e83" d="M0 147 216 83l86 69 19-5 82 37 75 12 77-32 34-3 58-37 21 3 72-43v144H0z"/>
<path fill="url(#lake)" d="M0 195h740v105H0z"/>
<path fill="#fff0bd" d="M425 197h102l-82 4 70 4-95 3 59 4-26 5 67 3-110 2 51-7-26-4 19-4-13-4zM412 227h117l-81 4zM456 236h39l-58 3z"/>
<path fill="#526c7c" d="M0 119 235 153 340 185 418 201H0zM740 114l-78 18-92 50-64 14h234z"/>
<g fill="#284d60"><path d="M0 145 281 184 392 230 0 267zM740 147 530 226l210 20z"/>${trees(570,741,-.37,214)}</g>
<g fill="#112f40"><path d="M740 192 446 300h289zM0 149 259 212 478 300H0z"/>${trees(505,741,-.37,284)}${trees(225,431,.4,205)}</g>
<path class="fade" fill="url(#fade)" d="M0 0h360v300H0z"/></svg>`
