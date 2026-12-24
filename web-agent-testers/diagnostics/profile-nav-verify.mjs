import { createRequire } from 'node:module'
const require = createRequire('C:/Users/premi/.web-agent-testers/')
const { chromium } = require('playwright')
const BASE = 'http://localhost:3101'
let fails = 0
function check(ok, msg, extra = '') {
  console.log(`${ok ? 'PASS' : 'FAIL'} ${msg}${extra ? ` — ${extra}` : ''}`)
  if (!ok) fails++
}
async function login(context, email, password) {
  const csrf = await (await context.request.get(`${BASE}/api/auth/csrf`)).json()
  const r = await context.request.post(`${BASE}/api/auth/callback/credentials`, {
    form: { csrfToken: csrf.csrfToken, identifier: email, password, callbackUrl: `${BASE}/`, json: 'true' },
    headers: { 'X-Auth-Return-Redirect': '1' },
  })
  if (!r.ok()) throw new Error('login ' + r.status())
}
const browser = await chromium.launch({ headless: true, args: ['--autoplay-policy=no-user-gesture-required'] })
try {
  const ctx = await browser.newContext({ baseURL: BASE, viewport: { width: 1280, height: 900 } })
  await login(ctx, process.env.WAT_PROFILE_NADIA_EMAIL, process.env.WAT_PROFILE_NADIA_PASSWORD)
  const p = await ctx.newPage()
  p.on('pageerror', e => console.log('PAGEERROR', String(e).slice(0, 200)))

  await p.goto('/')
  await p.waitForTimeout(900)
  // Feed -> Leaderboard -> Profile -> Back -> Leaderboard -> Back -> Feed
  await p.getByRole('button', { name: 'Leaderboard', exact: true }).click()
  await p.waitForTimeout(400)
  check((await p.locator('body').innerText()).includes('Top of the week'), 'leaderboard opens')
  await p.getByRole('button', { name: /^Profile/ }).first().click()
  await p.waitForTimeout(600)
  check((await p.locator('body').innerText()).includes('Edit Profile'), 'own profile opens')
  await p.evaluate(() => history.back())
  await p.waitForTimeout(700)
  check((await p.locator('body').innerText()).includes('Top of the week'), 'Back from profile returns to Leaderboard', p.url())
  await p.evaluate(() => history.back())
  await p.waitForTimeout(1200)
  check((await p.locator('body').innerText()).includes('Following') && (await p.locator('body').innerText()).includes('For You'), 'Back from Leaderboard returns to feed', p.url())

  // Own profile open beat overlay; close; Back returns feed
  await p.getByRole('button', { name: /^Profile/ }).first().click()
  await p.waitForTimeout(500)
  const ownBeat = p.getByRole('button', { name: /^Open nadia/ }).first()
  await ownBeat.click()
  await p.waitForTimeout(700)
  check((await p.getByRole('dialog', { name: 'Beat preview' }).count()) === 1, 'own beat opens owner Preview overlay')
  check((await p.locator('body').innerText()).includes('Edit Profile'), 'profile remains underneath own overlay')
  // Mobile insights overlap not test desktop
  await p.getByRole('button', { name: 'Close preview' }).click()
  await p.waitForTimeout(500)
  check((await p.getByRole('dialog').count()) === 0 && (await p.locator('body').innerText()).includes('Edit Profile'), 'closing own overlay stays on own profile')
  await p.evaluate(() => history.back())
  await p.waitForTimeout(500)
  check((await p.locator('body').innerText()).includes('For You'), 'Back after closing overlay returns to feed', p.url())

  // Own Playlists: click beat row -> owner overlay not purchase
  await p.getByRole('button', { name: /^Profile/ }).first().click()
  await p.waitForTimeout(500)
  await p.getByRole('button', { name: 'Playlists', exact: true }).click()
  await p.waitForTimeout(300)
  await p.getByRole('button', { name: /nadia Cover Test Pack 3 beats/ }).click()
  await p.waitForTimeout(300)
  const rowBeat = p.getByRole('button', { name: /^Open nadia/ }).first()
  await rowBeat.click()
  await p.waitForTimeout(500)
  check((await p.getByRole('dialog', { name: 'Beat preview' }).count()) === 1, 'own playlist beat opens owner overlay')
  check((await p.getByText('PURCHASE OPTIONS').count()) === 0, 'own playlist beat does not open Purchase Options')
  check((await p.getByRole('button', { name: /^Buy or make an offer/ }).count()) === 0, 'own playlist hides BUY/OFFER')
  await p.keyboard.press('Escape')
  await p.waitForTimeout(500)
  check((await p.locator('body').innerText()).includes('Edit Profile'), 'Escape closes overlay back to own playlist/profile')

  // Playlist editor save stays profile modal open with message
  await p.getByRole('button', { name: 'Edit playlist nadia Cover Test Pack' }).click()
  await p.waitForTimeout(400)
  const pe = p.getByRole('dialog', { name: 'Edit playlist' })
  await pe.getByRole('button', { name: 'Save details & cover' }).click()
  await pe.getByText('Playlist details saved.').waitFor({ timeout: 6000 })
  await p.waitForTimeout(1400)
  check((await pe.count()) === 1 && (await p.locator('body').innerText()).includes('Edit Profile'), 'playlist save stays on own profile with modal open')
  check((await p.locator('body').innerText()).includes('For You') === false, 'playlist save does not jump to feed')
  await pe.getByRole('button', { name: 'Close', exact: true }).click()
  await p.waitForTimeout(300)

  // Search dropdown closes on Escape and outside
  const search = p.getByLabel('Search people')
  await search.fill('wat_window')
  await p.waitForTimeout(1300)
  check((await p.getByText('@wat_window').count()) > 0, 'search results open')
  await search.press('Escape')
  await p.waitForTimeout(200)
  check((await p.getByText('@wat_window').count()) === 0, 'Escape closes search dropdown')
  await search.fill('wat_window')
  await p.waitForTimeout(1300)
  await p.mouse.click(900, 600)
  await p.waitForTimeout(200)
  check((await p.getByText('@wat_window').count()) === 0, 'outside click closes search dropdown')

  // Visitor profile from search: open, beat overlay, close, Back flow
  await search.fill('wat_window')
  await p.waitForTimeout(1300)
  await p.getByRole('button', { name: /@wat_window/ }).click()
  await p.waitForTimeout(900)
  check(new URL(p.url()).searchParams.get('user') === 'wat_window', 'search result opens viewed profile URL')
  const visitorBeat = p.getByRole('button', { name: 'Open Window Loose Beat' })
  await visitorBeat.click()
  await p.waitForTimeout(900)
  check((await p.getByRole('dialog', { name: 'Beat player' }).count()) === 1, 'visitor profile beat opens profile overlay')
  check(new URL(p.url()).searchParams.get('user') === 'wat_window', 'visitor profile beat keeps profile URL')
  const overlayText = await p.getByRole('dialog', { name: 'Beat player' }).innerText()
  check(overlayText.includes('Window Loose Beat'), 'visitor overlay shows clicked beat (not wrong beat)')
  check(!overlayText.includes('Static Mirage'), 'visitor overlay does not show wrong beat')
  check((await p.getByRole('button', { name: /^Like beat/ }).count()) > 0, 'visitor overlay has Like control')
  check((await p.getByText('Insights').count()) <= 1, 'visitor overlay has no owner insights button (profile behind text ignored by visible?)')
  await p.getByRole('button', { name: 'Close preview' }).click()
  await p.waitForTimeout(600)
  check((await p.getByRole('dialog', { name: 'Beat player' }).count()) === 0, 'close visitor overlay')
  check((await p.locator('body').innerText()).includes('wat_window') && (await p.locator('body').innerText()).includes('Follow'), 'visitor close returns to viewed profile')
  await p.evaluate(() => history.back())
  await p.waitForTimeout(600)
  check(new URL(p.url()).searchParams.get('user') === null && (await p.locator('body').innerText()).includes('Edit Profile'), 'Back from viewed profile returns to previous in-app profile', p.url())

  // Visitor playlist row opens overlay; Buy button remains
  await p.goto('/?user=wat_window')
  await p.waitForTimeout(2000)
  await p.getByRole('button', { name: 'Playlists', exact: true }).click()
  await p.waitForTimeout(300)
  const vpack = p.getByRole('button', { name: /Window Public Pack/ }).first()
  if (await vpack.count()) {
    await vpack.click()
    await p.waitForTimeout(300)
    const buyBtn = p.getByRole('button', { name: /^Buy or make a make|^Buy or make an offer/ }).first()
    check((await buyBtn.count()) > 0, 'visitor playlist keeps Buy/Offer button')
    await p.getByRole('button', { name: /^Open Window Free Beat/ }).click()
    await p.waitForTimeout(500)
    check((await p.getByRole('dialog', { name: 'Beat player' }).count()) === 1, 'visitor playlist beat row opens overlay')
    await p.keyboard.press('Escape')
    await p.waitForTimeout(400)
  }
  await ctx.close()

  // Mobile owner insights overlap test
  const mctx = await browser.newContext({ baseURL: BASE, viewport: { width: 390, height: 844 } })
  await login(mctx, process.env.WAT_PROFILE_AMELIE_EMAIL, process.env.WAT_PROFILE_AMELIE_PASSWORD)
  const mp = await mctx.newPage()
  await mp.goto('/?user=watp_amelie')
  await mp.waitForTimeout(2200)
  const mbeat = mp.getByRole('button', { name: /^Open amelie/ }).first()
  if (await mbeat.count()) {
    await mbeat.click()
    await mp.waitForTimeout(700)
    const ib = await mp.locator('button').evaluateAll(els => {
      for (const e of els) {
        if (e.innerText.trim() !== 'Insights') continue
        const r = e.getBoundingClientRect()
        if (r.width > 0 && r.height > 0) return { x: r.x, y: r.y, width: r.width, height: r.height }
      }
      return null
    })
    const sb = await mp.getByRole('button', { name: /^Save beat/ }).evaluateAll(els => {
      for (const e of els) {
        const r = e.getBoundingClientRect()
        if (r.width > 0 && r.height > 0) return { x: r.x, y: r.y, width: r.width, height: r.height }
      }
      return null
    })
    const overlap =
      ib && sb && !(ib.x + ib.width <= sb.x || sb.x + sb.width <= ib.x || ib.y + ib.height <= sb.y || sb.y + sb.height <= ib.y)
    check(!overlap, 'mobile Insights button does not overlap Save beat', JSON.stringify({ ib, sb }))
    check(!!sb, 'mobile Save beat is visible')
  } else {
    check(false, 'mobile own beat tile found')
  }
  await mctx.close()
} finally {
  await browser.close()
}
console.log('FAILURES', fails)
process.exit(fails ? 1 : 0)
