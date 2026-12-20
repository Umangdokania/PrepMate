/** Layered landscape for the home page. The foreground fades into the text area. */
export function Trail() {
  return <svg className="trail" aria-hidden="true" viewBox="0 0 650 300" preserveAspectRatio="xMaxYMid slice">
    <defs>
      <linearGradient id="dusk" x2="0" y2="1">
        <stop stopColor="#8487c6"/><stop offset=".53" stopColor="#ffc0a1"/><stop offset="1" stopColor="#ffe9ac"/>
      </linearGradient>
      <linearGradient id="mist">
        <stop stopColor="#19264a"/><stop offset=".55" stopColor="#19264a" stopOpacity="0"/>
      </linearGradient>
      <linearGradient id="pine" x2="0" y2="1">
        <stop stopColor="#307580"/><stop offset="1" stopColor="#0c374b"/>
      </linearGradient>
    </defs>
    <path fill="url(#dusk)" d="M0 0H650V300H0Z"/>
    <g className="daybreak" fill="#fff3ca"><circle cx="444" cy="126" r="89" opacity=".12"/><circle cx="444" cy="126" r="67" opacity=".2"/><circle cx="444" cy="126" r="49"/></g>
    <g fill="#fff6ec" opacity=".52"><path d="M220 88Q250 86 263 80Q275 71 291 82L339 88Z M531 66L564 61Q573 51 591 59L639 66Z M465 106L528 101L567 106Z"/></g>
    <path fill="#ae89a1" d="M0 79L170 153L247 107L338 168L397 123L438 150L527 114L650 175V300H0Z"/>
    <path fill="#766f9b" d="M0 190L246 167L306 119L381 170L420 159L479 185L550 121L610 89L650 112V300H0Z"/>
    <path fill="#495989" d="M0 81L195 130L270 178L333 154L398 192L486 209L650 120V300H0Z"/>
    <path fill="url(#pine)" d="M0 173Q212 140 373 221Q462 219 524 164Q570 126 650 142V300H0Z"/>
    <path fill="#163956" d="M0 220Q222 167 381 247Q479 283 650 185V300H0Z"/>
    <path fill="#0d263d" d="M0 250Q226 217 408 278Q486 294 566 244L650 214V300H0Z"/>
    <path fill="#ffdaaa" d="M302 300Q351 264 454 252C555 240 415 226 491 203Q534 190 548 151Q534 193 498 206C430 228 579 242 469 261Q387 275 374 300Z"/>
    <path stroke="#20304f" strokeWidth="3" d="M549 153V99"/><path fill="#ff704f" d="M550 100Q563 93 583 104L572 109L582 118Q566 108 550 115Z"/>
    <g className="flight" fill="none" stroke="#303657" strokeWidth="2" strokeLinecap="round"><path d="M339 61q8 -2 12 5q4 -8 13 -8M378 44q5 0 8 4q3 -6 9 -6M354 90q4 -1 7 3q3 -5 8 -5"/></g>
    <path fill="url(#mist)" d="M0 0H650V300H0Z"/>
  </svg>;
}
