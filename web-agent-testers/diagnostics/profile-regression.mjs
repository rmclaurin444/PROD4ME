// Final profile regression pass across all 7 personas (local only).
// Covers the fixes from the profile round in the real browser engines.
// Run: node web-agent-testers/diagnostics/profile-regression.mjs

import fs from 'node:fs'
import path from 'node:path'
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)
const { chromium, firefox, webkit } = require('C:/Users/premi/.web-agent-testers/node_modules/playwright')
const BASE = 'http://localhost:3100'
const FIX = path.resolve('web-agent-testers/fixtures')
const CHECKS = []
function check(persona, name, pass, detail) {
  CHECKS.push({ persona, name, pass: Boolean(pass), detail })
  console.log(`${pass ? 'PASS' : 'FAIL'} [${persona}] ${name}${detail === undefined ? '' : ' :: ' + (typeof detail === 'string' ? detail : JSON.stringify(detail))}`)
}

async function login(page, email) {
  await page.goto(`${BASE}/login`, { waitUntil: 'domcontentloaded', timeout: 60000 })
  await page.getByRole('button', { name: 'Log in', exact: true }).waitFor({ timeout: 60000 })
  await page.waitForTimeout(900)
  await page.getByLabel(/email|username|phone/i).first().fill(email)
  await page.getByLabel(/password/i).first().fill('password123')
  await page.getByRole('button', { name: 'Log in', exact: true }).click({ timeout: 30000 })
  await page.waitForURL(u => !u.pathname.startsWith('/login'), { timeout: 30000 })
  await page.waitForTimeout(700)
}

async function box(locator) {
  const b = await locator.boundingBox()
  return b ? { w: Math.round(b.width * 10) / 10, h: Math.round(b.height * 10) / 10, x: b.x, y: b.y } : null
}

async function setColor(locator, value) {
  await locator.evaluate((el, v) => {
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set
    setter.call(el, v)
    el.dispatchEvent(new Event('input', { bubbles: true }))
    el.dispatchEvent(new Event('change', { bubbles: true }))
  }, value)
}

async function setCustomTheme(page, dialog, values = { accent: '#ff00aa', bg: '#1a1030', text: '#ffe9b0' }) {
  await setColor(dialog.getByLabel('Choose profile accent color'), values.accent)
  await setColor(dialog.getByLabel('Background', { exact: true }), values.bg)
  await setColor(dialog.getByLabel('Text color', { exact: true }), values.text)
}

async function verifyThemePersisted(page, username, values = { accent: '#ff00aa', bg: '#1a1030', text: '#ffe9b0' }) {
  await page.goto(`${BASE}/?user=${username}`, { waitUntil: 'domcontentloaded', timeout: 60000 })
  await page.getByRole('button', { name: 'Edit Profile', exact: true }).waitFor({ timeout: 30000 })
  await page.getByRole('button', { name: 'Edit Profile', exact: true }).click()
  const dialog = page.getByRole('dialog', { name: 'Edit Profile' })
  await dialog.waitFor()
  const got = {
    accent: await dialog.getByLabel('Choose profile accent color').inputValue(),
    bg: await dialog.getByLabel('Background', { exact: true }).inputValue(),
    text: await dialog.getByLabel('Text color', { exact: true }).inputValue(),
  }
  return { dialog, got, ok: got.accent === values.accent && got.bg === values.bg && got.text === values.text }
}

async function runPersona(name, fn) {
  try { await fn() } catch (err) { check(name, 'persona flow completed', false, err.message) }
}

const launched = {}
async function browserFor(name) {
  if (!launched[name]) launched[name] = await name.launch()
  return launched[name]
}

try {
  // ── Nadia: media, theme, bad uploads, playlists, producer message, username ──
  await runPersona('nadia', async () => {
    const b = await browserFor(chromium)
    const c = await b.newContext({ viewport: { width: 1280, height: 800 }, colorScheme: 'dark' })
    const p = await c.newPage()
    const badAssetUrls = []
    p.on('response', r => { if (r.status() >= 400 && /\/avatars\/|\/banners\//.test(r.url())) badAssetUrls.push([r.status(), r.url()]) })
    await login(p, 'watprofile.nadia.owner@example.com')
    await p.goto(`${BASE}/?user=watp_nadia`, { waitUntil: 'domcontentloaded', timeout: 60000 })
    await p.getByRole('button', { name: 'Edit Profile', exact: true }).waitFor({ timeout: 30000 })
    check('nadia', 'own ?user= URL shows owner Edit Profile, no Follow/Message',
      (await p.getByRole('button', { name: 'Follow', exact: true }).count()) === 0 &&
      (await p.getByRole('button', { name: 'Message', exact: true }).count()) === 0)

    const searchBox = await box(p.getByLabel('Search people'))
    check('nadia', 'search target >= 24x24', searchBox && searchBox.w >= 24 && searchBox.h >= 24, searchBox)

    await p.getByRole('button', { name: 'Edit Profile', exact: true }).click()
    let dialog = p.getByRole('dialog', { name: 'Edit Profile' })
    await dialog.waitFor()
    await setCustomTheme(p, dialog)
    // valid avatar + banner
    await dialog.locator('input[type=file]').nth(0).setInputFiles(path.join(FIX, 'avatar-square.png'))
    await p.getByRole('dialog', { name: 'Crop profile picture' }).waitFor()
    await p.getByRole('button', { name: 'Use this crop', exact: true }).click()
    await p.getByRole('dialog', { name: 'Crop profile picture' }).waitFor({ state: 'hidden' })
    await dialog.locator('input[type=file]').nth(1).setInputFiles(path.join(FIX, 'banner-wide.png'))
    await p.getByRole('dialog', { name: 'Crop banner' }).waitFor()
    await p.getByRole('button', { name: 'Use this crop', exact: true }).click()
    await p.getByRole('dialog', { name: 'Crop banner' }).waitFor({ state: 'hidden' })
    await dialog.getByRole('button', { name: 'Save changes', exact: true }).click()
    await dialog.waitFor({ state: 'hidden', timeout: 15000 })
    await p.waitForTimeout(600)
    const immediate = await p.evaluate(() => ({
      imgs: [...document.querySelectorAll('img')].map(i => i.getAttribute('src')).filter(Boolean),
      bgs: [...document.querySelectorAll('div')].map(d => getComputedStyle(d).backgroundImage).filter(b => b && b !== 'none').join(' '),
    }))
    check('nadia', 'saved avatar+banner render immediately via blob URLs',
      immediate.imgs.some(s => s.startsWith('blob:')) && immediate.bgs.includes('blob:') && badAssetUrls.length === 0, badAssetUrls)

    const afterReload = await p.goto(`${BASE}/?user=watp_nadia`, { waitUntil: 'domcontentloaded', timeout: 60000 })
    await p.getByRole('button', { name: 'Edit Profile', exact: true }).waitFor({ timeout: 30000 })
    await p.waitForTimeout(500)
    const reloaded = await p.evaluate(async () => {
      const imgs = [...document.querySelectorAll('img')].map(i => i.getAttribute('src')).filter(Boolean)
      const bgs = [...document.querySelectorAll('div')].map(d => getComputedStyle(d).backgroundImage).filter(b => b && b !== 'none').join(' ')
      const avatar = imgs.find(s => s.includes('/prod4me-public/avatars/'))
      const bannerMatch = bgs.match(/http:\/\/localhost:9000\/prod4me-public\/banners\/[^"')]+/)
      const banner = bannerMatch ? bannerMatch[0] : null
      return { avatar, banner, avatarStatus: avatar ? (await fetch(avatar)).status : 0, bannerStatus: banner ? (await fetch(banner)).status : 0 }
    })
    check('nadia', 'avatar+banner persist on reload and load 200',
      reloaded.avatarStatus === 200 && reloaded.bannerStatus === 200, reloaded)

    const theme = await verifyThemePersisted(p, 'watp_nadia')
    check('nadia', 'custom theme persists after reload', theme.ok, theme.got)

    // Delete beat target + focus ring class
    await theme.dialog.getByRole('button', { name: 'Close', exact: true }).click()
    const del = await box(p.getByRole('button', { name: /^Delete .*Beat/ }).first())
    const openCls = await p.getByRole('button', { name: /^Open .*Beat/ }).first().getAttribute('class')
    check('nadia', 'beat delete target >= 24x24 and beat card inset focus ring',
      del && del.w >= 24 && del.h >= 24 && Boolean(openCls && openCls.includes('focus-visible:ring-2')), { del, ring: openCls?.includes('focus-visible:ring-2') })

    // bad uploads
    await p.getByRole('button', { name: 'Edit Profile', exact: true }).click()
    dialog = p.getByRole('dialog', { name: 'Edit Profile' }); await dialog.waitFor()
    const files = dialog.locator('input[type=file]')
    await files.nth(0).setInputFiles(path.join(FIX, 'not-an-image.txt'))
    await p.waitForTimeout(400)
    const nonImage = await dialog.getByText('Please choose a PNG, JPEG or WebP image.', { exact: true }).isVisible().catch(() => false)
    const blankCrop = await p.getByRole('dialog', { name: 'Crop profile picture' }).count()
    await files.nth(1).setInputFiles(path.join(FIX, 'oversize-avatar.png'))
    await p.waitForTimeout(400)
    const oversize = await dialog.getByText('File too large. Max banner size is 5MB', { exact: true }).isVisible().catch(() => false)
    const bigCrop = await p.getByRole('dialog', { name: 'Crop banner' }).count()
    await p.keyboard.press('Escape')
    check('nadia', 'invalid + oversize uploads show errors and no crop dialog', nonImage && blankCrop === 0 && oversize && bigCrop === 0, { nonImage, blankCrop, oversize, bigCrop })

    // visitor theme + playlists + producer Message
    await p.goto(`${BASE}/?user=watt_nadia`, { waitUntil: 'domcontentloaded', timeout: 60000 })
    await p.getByText(/Producer target for Nadia/i).waitFor({ timeout: 30000 })
    const badgeBg = await p.locator('span.inline-block.rounded-full', { hasText: 'Producer' }).first().evaluate(el => getComputedStyle(el).backgroundColor)
    check('nadia', 'visitor profile uses owner theme accent', badgeBg === 'rgb(255, 127, 102)', badgeBg)
    await p.getByRole('button', { name: 'Playlists', exact: true }).click()
    const playlistVisible = await p.getByText('nadia target Test Pack', { exact: false }).first().isVisible().catch(() => false)
    const noPlaylistMsg = await p.getByText('No playlists yet.', { exact: true }).isVisible().catch(() => false)
    check('nadia', 'visitor playlist visible, not empty', playlistVisible && !noPlaylistMsg)
    await p.getByRole('button', { name: 'Message', exact: true }).click()
    const input = p.getByLabel('Write a message', { exact: true })
    await input.waitFor({ timeout: 15000 }); await p.waitForTimeout(700)
    const inputBox = await box(input)
    check('nadia', 'producer Message opens conversation composer on screen', inputBox && inputBox.y >= 0 && inputBox.y + inputBox.h <= 800, inputBox)

    // username rename immediate + old URL not found
    await p.getByRole('button', { name: 'Open settings' }).click(); await p.waitForTimeout(1000)
    await p.getByLabel('Username', { exact: true }).fill('watp_nadia_fix')
    await p.getByRole('button', { name: 'Save username' }).click()
    await p.getByText('Username saved.', { exact: true }).waitFor({ timeout: 15000 }); await p.waitForTimeout(1000)
    await p.getByRole('button', { name: 'Close settings' }).click(); await p.waitForTimeout(700)
    const sidebarNew = await p.locator('aside').getByText('watp_nadia_fix', { exact: true }).count()
    await p.goto(`${BASE}/?user=watp_nadia`, { waitUntil: 'domcontentloaded', timeout: 60000 })
    await p.getByRole('heading', { name: 'User not found', exact: true }).waitFor({ timeout: 15000 })
    const oldNotFound = await p.getByRole('heading', { name: 'User not found', exact: true }).isVisible()
    await p.goto(`${BASE}/?user=watp_nadia_fix`, { waitUntil: 'domcontentloaded', timeout: 60000 })
    await p.getByRole('button', { name: 'Edit Profile', exact: true }).waitFor({ timeout: 15000 })
    check('nadia', 'rename updates UI immediately; old URL not-found; new own URL owner view', sidebarNew > 0 && oldNotFound)
    await c.close()
  })

  // ── Paul: WebKit keyboard dialog focus/file picker/lists/targets ──
  await runPersona('paul', async () => {
    const b = await browserFor(webkit)
    const c = await b.newContext({ viewport: { width: 1280, height: 800 }, colorScheme: 'dark' })
    const p = await c.newPage()
    await login(p, 'watprofile.paul.owner@example.com')
    await p.goto(`${BASE}/?user=watp_paul`, { waitUntil: 'domcontentloaded', timeout: 60000 })
    const trigger = p.getByRole('button', { name: 'Edit Profile', exact: true })
    await trigger.waitFor({ timeout: 30000 }); await trigger.click()
    const dialog = p.getByRole('dialog', { name: 'Edit Profile' }); await dialog.waitFor(); await p.waitForTimeout(300)
    const initial = await p.evaluate(() => ({ inDialog: Boolean(document.activeElement?.closest('[role=dialog]')), label: document.activeElement?.getAttribute('aria-label') }))
    let trapped = true
    for (let i = 0; i < 22; i++) { await p.keyboard.press('Tab'); if (!(await p.evaluate(() => Boolean(document.activeElement?.closest('[role=dialog]'))))) { trapped = false; break } }
    let pickerReached = false
    await dialog.getByRole('button', { name: 'Close', exact: true }).focus()
    for (let i = 0; i < 16; i++) {
      await p.keyboard.press('Tab')
      const info = await p.evaluate(() => ({ text: (document.activeElement?.textContent || '').trim(), tag: document.activeElement?.tagName }))
      if (info.text === 'Click to choose a picture (1:1 crop)' && info.tag === 'BUTTON') { pickerReached = true; break }
    }
    let chooserOpened = false
    if (pickerReached) {
      await p.waitForTimeout(200)
      try {
        const chooserPromise = p.waitForEvent('filechooser', { timeout: 8000 })
        await p.keyboard.press('Enter')
        const chooser = await chooserPromise
        chooserOpened = Boolean(chooser)
      } catch { chooserOpened = false }
    }
    await p.keyboard.press('Escape'); // crop if open
    await p.keyboard.press('Escape'); // edit
    await dialog.waitFor({ state: 'hidden', timeout: 5000 })
    const focusBack = await p.evaluate(() => (document.activeElement?.textContent || '').trim() === 'Edit Profile')
    check('paul', 'Edit Profile traps focus, keyboard file picker opens, Escape restores focus', initial.inDialog && trapped && pickerReached && chooserOpened && focusBack, { initial, trapped, pickerReached, chooserOpened, focusBack })

    await p.goto(`${BASE}/?user=watt_paul`, { waitUntil: 'domcontentloaded', timeout: 60000 })
    await p.getByText(/Artist target for Paul/i).waitFor({ timeout: 30000 })
    const followers = p.getByRole('button', { name: /35 followers/i }).first()
    const fBox = await box(followers)
    const followingBox = await box(p.getByRole('button', { name: /4 following/i }).first())
    await followers.click()
    const listDialog = p.getByRole('dialog', { name: /Followers of watt_paul/i }); await listDialog.waitFor(); await p.waitForTimeout(500)
    const listInitial = await p.evaluate(() => Boolean(document.activeElement?.closest('[role=dialog]')))
    let listTrapped = true
    for (let i = 0; i < 8; i++) { await p.keyboard.press('Tab'); if (!(await p.evaluate(() => Boolean(document.activeElement?.closest('[role=dialog]'))))) { listTrapped = false; break } }
    await p.keyboard.press('Escape'); await listDialog.waitFor({ state: 'hidden', timeout: 5000 })
    const listFocusBack = await p.evaluate(() => (document.activeElement?.textContent || '').replace(/\s+/g, ' ').includes('35 followers'))
    check('paul', 'followers modal traps focus, Escape closes, focus returns; count targets >= 24 high',
      listInitial && listTrapped && listFocusBack && fBox && fBox.h >= 24 && followingBox && followingBox.h >= 24, { fBox, followingBox, listTrapped, listFocusBack })
    await c.close()
  })

  // ── Ines: Firefox loading state, not-found, playlists, Back from beat, follow ──
  await runPersona('ines', async () => {
    const b = await browserFor(firefox)
    const c = await b.newContext({ viewport: { width: 1280, height: 800 } })
    const p = await c.newPage()
    await login(p, 'watprofile.ines.owner@example.com')
    await p.route('**/api/users/doesnotexist_wat', async route => { await new Promise(r => setTimeout(r, 700)); await route.continue() })
    await p.goto(`${BASE}/?user=doesnotexist_wat`, { waitUntil: 'domcontentloaded', timeout: 60000 }); await p.waitForTimeout(180)
    const loadingMissing = await p.locator('body').innerText()
    await p.getByRole('heading', { name: 'User not found', exact: true }).waitFor({ timeout: 15000 })
    const notFound = await p.getByRole('button', { name: 'Back', exact: true }).isVisible()
    check('ines', 'missing profile shows loading, then User not found + Back (no feed flash)',
      loadingMissing.includes('Loading profile') && !loadingMissing.includes('Personalizing your Discover') && notFound)
    await p.unroute('**/api/users/doesnotexist_wat')

    await p.route('**/api/users/watt_ines', async route => { await new Promise(r => setTimeout(r, 700)); await route.continue() })
    await p.goto(`${BASE}/?user=watt_ines`, { waitUntil: 'domcontentloaded', timeout: 60000 }); await p.waitForTimeout(180)
    const loadingProfile = await p.locator('body').innerText()
    await p.getByText(/Producer target for Ines/i).waitFor({ timeout: 15000 })
    check('ines', 'profile deep-link shows loading state, not Discover feed',
      loadingProfile.includes('Loading profile') && !loadingProfile.includes('Personalizing your Discover'))
    await p.unroute('**/api/users/watt_ines')

    await p.getByRole('button', { name: 'Playlists', exact: true }).click()
    check('ines', 'visitor playlist visible', await p.getByText('ines target Test Pack', { exact: false }).first().isVisible().catch(() => false))

    const followBtn = p.getByRole('button', { name: 'Follow', exact: true }).first()
    await followBtn.click()
    await p.getByRole('button', { name: 'Following', exact: true }).first().waitFor({ timeout: 5000 })
    await p.goto(`${BASE}/?user=watt_ines`, { waitUntil: 'domcontentloaded', timeout: 60000 })
    await p.getByText(/Producer target for Ines/i).waitFor({ timeout: 15000 })
    const persistedFollowing = await p.getByRole('button', { name: 'Following', exact: true }).count() > 0
    await p.getByRole('button', { name: 'Following', exact: true }).click()
    await p.getByRole('button', { name: 'Follow', exact: true }).first().waitFor({ timeout: 5000 })
    check('ines', 'follow/unfollow persists across reload', persistedFollowing)

    const beatBtn = p.getByRole('button', { name: /^Open ines target Beat / }).first()
    await beatBtn.click()
    await p.waitForURL(u => u.pathname === '/' && !u.search, { timeout: 15000 }); await p.waitForTimeout(800)
    await p.goBack({ waitUntil: 'domcontentloaded' }); await p.waitForURL(u => u.searchParams.get('user') === 'watt_ines', { timeout: 15000 })
    await p.getByText(/Producer target for Ines/i).waitFor({ timeout: 15000 })
    check('ines', 'browser Back from profile-opened beat restores profile', await p.getByText(/Producer target for Ines/i).isVisible())
    await c.close()
  })

  // ── Tom: WebKit 320 mobile layout, theme grid, zoom target, playlists, modal close, composer ──
  await runPersona('tom', async () => {
    const b = await browserFor(webkit)
    const c = await b.newContext({ viewport: { width: 320, height: 568 }, colorScheme: 'dark' })
    const p = await c.newPage()
    await login(p, 'watprofile.tom.owner@example.com')
    await p.goto(`${BASE}/?user=watp_tom`, { waitUntil: 'domcontentloaded', timeout: 60000 })
    await p.getByRole('button', { name: 'Edit Profile', exact: true }).waitFor({ timeout: 30000 })
    await p.waitForTimeout(500)
    const ownWidth = await p.evaluate(() => ({ doc: document.documentElement.scrollWidth, inner: window.innerWidth }))
    check('tom', '320px own profile no horizontal overflow', ownWidth.doc <= ownWidth.inner, ownWidth)
    await p.getByRole('button', { name: 'Edit Profile', exact: true }).click()
    const dialog = p.getByRole('dialog', { name: 'Edit Profile' }); await dialog.waitFor(); await p.waitForTimeout(300)
    const modalWidth = await dialog.evaluate(el => ({ client: el.clientWidth, scroll: el.scrollWidth }))
    const acid = await box(dialog.getByRole('button', { name: 'acid', exact: true }))
    const cyan = await box(dialog.getByRole('button', { name: 'cyan', exact: true }))
    const coral = await box(dialog.getByRole('button', { name: 'coral', exact: true }))
    await dialog.locator('input[type=file]').nth(0).setInputFiles(path.join(FIX, 'avatar-square.png'))
    await p.getByRole('dialog', { name: 'Crop profile picture' }).waitFor()
    const zoom = await box(p.getByRole('slider', { name: 'Zoom' }))
    await p.keyboard.press('Escape'); await p.keyboard.press('Escape'); await dialog.waitFor({ state: 'hidden' })
    check('tom', '320px edit modal no overflow, 2-col theme grid, zoom target >= 24 high',
      modalWidth.scroll <= modalWidth.client && acid && cyan && coral && acid.y === cyan.y && coral.y > acid.y && zoom && zoom.h >= 24,
      { modalWidth, acid, cyan, coral, zoom })

    const searchBox = await box(p.getByLabel('Search people'))
    await p.goto(`${BASE}/?user=watt_tom`, { waitUntil: 'domcontentloaded', timeout: 60000 })
    await p.getByText(/Producer target for Tom/i).waitFor({ timeout: 30000 })
    await p.getByRole('button', { name: 'Playlists', exact: true }).click()
    const playlist = await p.getByText('tom target Test Pack', { exact: false }).first().isVisible().catch(() => false)
    const followers = p.getByRole('button', { name: /35 followers/i }).first()
    const fBox = await box(followers)
    await followers.click()
    const listDialog = p.getByRole('dialog', { name: /Followers of watt_tom/i }); await listDialog.waitFor(); await p.waitForTimeout(500)
    await p.evaluate(() => { const d = document.querySelector('[role=dialog][aria-label^="Followers"]'); const sc = d?.querySelector('.overflow-y-auto'); if (sc) sc.scrollTop = sc.scrollHeight })
    await p.waitForTimeout(200)
    const closeBox = await listDialog.getByRole('button', { name: 'Close list' }).boundingBox()
    const closeVisible = Boolean(closeBox && closeBox.y >= 0 && closeBox.y + closeBox.height <= 568)
    await p.keyboard.press('Escape'); await listDialog.waitFor({ state: 'hidden', timeout: 5000 })
    check('tom', 'mobile playlist visible; search/follower targets >= 24; modal close stays visible + Escape',
      playlist && searchBox && searchBox.w >= 24 && searchBox.h >= 24 && fBox && fBox.h >= 24 && closeVisible, { playlist, searchBox, fBox, closeVisible })

    await p.getByRole('button', { name: 'Message', exact: true }).click()
    const input = p.getByLabel('Write a message', { exact: true }); await input.waitFor({ timeout: 15000 }); await p.waitForTimeout(700)
    const inBox = await box(input)
    const nav = await p.evaluate(() => { const n = document.querySelector('div.fixed.bottom-0'); const r = n?.getBoundingClientRect(); return r ? { top: r.top, bottom: r.bottom } : null })
    check('tom', 'message composer visible above mobile bottom nav', inBox && nav && inBox.y >= 0 && inBox.y + inBox.h <= nav.top, { inBox, nav })
    await c.close()
  })

  // ── Amelie: Chromium Pixel 7 dark custom theme, visitor theme, follow, producer Message ──
  await runPersona('amelie', async () => {
    const b = await browserFor(chromium)
    const c = await b.newContext({ viewport: { width: 412, height: 915 }, colorScheme: 'dark' })
    const p = await c.newPage()
    await login(p, 'watprofile.amelie.owner@example.com')
    await p.goto(`${BASE}/?user=watp_amelie`, { waitUntil: 'domcontentloaded', timeout: 60000 })
    await p.getByRole('button', { name: 'Edit Profile', exact: true }).waitFor({ timeout: 30000 }); await p.getByRole('button', { name: 'Edit Profile', exact: true }).click()
    let dialog = p.getByRole('dialog', { name: 'Edit Profile' }); await dialog.waitFor()
    await setCustomTheme(p, dialog)
    await dialog.getByRole('button', { name: 'Save changes', exact: true }).click(); await dialog.waitFor({ state: 'hidden', timeout: 15000 })
    const theme = await verifyThemePersisted(p, 'watp_amelie')
    await theme.dialog.getByRole('button', { name: 'Close', exact: true }).click()
    check('amelie', 'custom theme persists after reload in dark mobile', theme.ok, theme.got)

    await p.goto(`${BASE}/?user=watt_amelie`, { waitUntil: 'domcontentloaded', timeout: 60000 })
    await p.getByText(/Producer target for Amelie/i).waitFor({ timeout: 30000 })
    const badgeBg = await p.locator('span.inline-block.rounded-full', { hasText: 'Producer' }).first().evaluate(el => getComputedStyle(el).backgroundColor)
    const follow = p.getByRole('button', { name: 'Follow', exact: true }).first()
    await follow.click()
    await p.getByRole('button', { name: 'Following', exact: true }).first().waitFor({ timeout: 5000 })
    const following = await p.getByRole('button', { name: 'Following', exact: true }).count() > 0
    await p.getByRole('button', { name: 'Message', exact: true }).click()
    const input = p.getByLabel('Write a message', { exact: true }); await input.waitFor({ timeout: 15000 }); await p.waitForTimeout(700)
    const inBox = await box(input)
    const nav = await p.evaluate(() => { const n = document.querySelector('div.fixed.bottom-0'); const r = n?.getBoundingClientRect(); return r ? { top: r.top } : null })
    check('amelie', 'visitor theme, follow, producer Message composer above nav',
      badgeBg === 'rgb(255, 127, 102)' && following && inBox && nav && inBox.y >= 0 && inBox.y + inBox.h <= nav.top, { badgeBg, following, inBox, nav })
    await c.close()
  })

  // ── Lena: WebKit 430 reduced motion custom theme, visitor theme, overflow ──
  await runPersona('lena', async () => {
    const b = await browserFor(webkit)
    const c = await b.newContext({ viewport: { width: 430, height: 932 }, colorScheme: 'dark', reducedMotion: 'reduce' })
    const p = await c.newPage()
    await login(p, 'watprofile.lena.owner@example.com')
    await p.goto(`${BASE}/?user=watp_lena`, { waitUntil: 'domcontentloaded', timeout: 60000 })
    await p.getByRole('button', { name: 'Edit Profile', exact: true }).waitFor({ timeout: 30000 }); await p.getByRole('button', { name: 'Edit Profile', exact: true }).click()
    let dialog = p.getByRole('dialog', { name: 'Edit Profile' }); await dialog.waitFor(); await p.waitForTimeout(300)
    const reduced = await p.evaluate(() => matchMedia('(prefers-reduced-motion: reduce)').matches)
    const runningAnimations = await p.evaluate(() => document.getAnimations().filter(a => a.playState === 'running').length)
    await setCustomTheme(p, dialog)
    await dialog.getByRole('button', { name: 'Save changes', exact: true }).click(); await dialog.waitFor({ state: 'hidden', timeout: 15000 })
    const theme = await verifyThemePersisted(p, 'watp_lena')
    await theme.dialog.getByRole('button', { name: 'Close', exact: true }).click()

    await p.goto(`${BASE}/?user=watt_lena`, { waitUntil: 'domcontentloaded', timeout: 60000 })
    await p.getByText(/Artist target for Lena/i).waitFor({ timeout: 30000 })
    const badgeBg = await p.locator('span.inline-block.rounded-full', { hasText: 'Artist' }).count() ? null : null
    const width = await p.evaluate(() => ({ doc: document.documentElement.scrollWidth, inner: window.innerWidth }))
    const followH = await box(p.getByRole('button', { name: 'Follow', exact: true }).first())
    check('lena', 'reduced motion + custom theme persistence + 430px visitor width + target size',
      reduced && runningAnimations === 0 && theme.ok && width.doc <= width.inner && followH && followH.h >= 24,
      { reduced, runningAnimations, theme: theme.got, width, followH })
    await c.close()
  })

  // ── Arjun: Chromium mobile bio validation, bad uploads, empty target, follow, targets ──
  await runPersona('arjun', async () => {
    const b = await browserFor(chromium)
    const c = await b.newContext({ viewport: { width: 360, height: 780 }, colorScheme: 'dark' })
    const p = await c.newPage()
    let patchCount = 0
    p.on('request', r => { if (r.method() === 'PATCH' && r.url().endsWith('/api/profile')) patchCount++ })
    await login(p, 'watprofile.arjun.owner@example.com')
    await p.goto(`${BASE}/?user=watp_arjun`, { waitUntil: 'domcontentloaded', timeout: 60000 })
    await p.getByRole('button', { name: 'Edit Profile', exact: true }).waitFor({ timeout: 30000 }); await p.getByRole('button', { name: 'Edit Profile', exact: true }).click()
    const dialog = p.getByRole('dialog', { name: 'Edit Profile' }); await dialog.waitFor()
    const bio = dialog.getByLabel('Profile bio', { exact: true })
    await bio.fill('x'.repeat(501))
    await dialog.getByRole('button', { name: 'Save changes', exact: true }).click(); await p.waitForTimeout(400)
    const errorVisible = await dialog.getByText('Bio is too long (max 500 characters)', { exact: true }).isVisible()
    const noPatch = patchCount === 0
    await dialog.getByRole('button', { name: 'cyan', exact: true }).click()
    const errorCleared = !(await dialog.getByText('Bio is too long (max 500 characters)', { exact: true }).isVisible().catch(() => false))
    await bio.fill('Short bio from Arjun.'); await p.waitForTimeout(150)
    const errorClearedTyping = !(await dialog.getByText('Bio is too long (max 500 characters)', { exact: true }).isVisible().catch(() => false))
    const files = dialog.locator('input[type=file]')
    await files.nth(0).setInputFiles(path.join(FIX, 'not-an-image.txt')); await p.waitForTimeout(300)
    const badType = await dialog.getByText('Please choose a PNG, JPEG or WebP image.', { exact: true }).isVisible().catch(() => false)
    await files.nth(1).setInputFiles(path.join(FIX, 'oversize-avatar.png')); await p.waitForTimeout(300)
    const tooBig = await dialog.getByText('File too large. Max banner size is 5MB', { exact: true }).isVisible().catch(() => false)
    const dialogs = await p.getByRole('dialog').count()
    await p.keyboard.press('Escape')
    const ownW = await p.evaluate(() => ({ doc: document.documentElement.scrollWidth, inner: window.innerWidth }))
    check('arjun', '501 bio pre-validated (no PATCH), clears on edit; bad/oversize uploads rejected; 360px no overflow',
      errorVisible && noPatch && errorCleared && errorClearedTyping && badType && tooBig && dialogs === 1 && ownW.doc <= ownW.inner,
      { errorVisible, noPatch, errorCleared, errorClearedTyping, badType, tooBig, dialogs, ownW })

    await p.goto(`${BASE}/?user=watt_arjun`, { waitUntil: 'domcontentloaded', timeout: 60000 })
    await p.getByText(/Empty producer target for Arjun/i).waitFor({ timeout: 30000 })
    await p.getByRole('button', { name: 'Playlists', exact: true }).click()
    const emptyState = await p.getByText('No playlists yet.', { exact: true }).isVisible()
    const searchBox = await box(p.getByLabel('Search people'))
    const follow = p.getByRole('button', { name: 'Follow', exact: true }).first()
    const followBox = await box(follow)
    await follow.click(); await p.getByRole('button', { name: 'Following', exact: true }).first().waitFor({ timeout: 5000 })
    const followed = await p.getByText(/36 followers/i).first().isVisible().catch(() => false)
    await p.getByRole('button', { name: 'Following', exact: true }).first().click(); await p.getByRole('button', { name: 'Follow', exact: true }).first().waitFor({ timeout: 5000 })
    const unfollowed = await p.getByText(/35 followers/i).first().isVisible().catch(() => false)
    check('arjun', 'empty target states + follow/unfollow + search/follow target sizes',
      emptyState && searchBox && searchBox.w >= 24 && searchBox.h >= 24 && followBox && followBox.w >= 24 && followBox.h >= 24 && followed && unfollowed,
      { emptyState, searchBox, followBox, followed, unfollowed })
    await c.close()
  })
} finally {
  for (const b of Object.values(launched)) await b.close().catch(() => {})
}

const passed = CHECKS.filter(c => c.pass).length
const failed = CHECKS.filter(c => !c.pass)
const out = { completedAt: new Date().toISOString(), base: BASE, total: CHECKS.length, passed, failed: failed.length, checks: CHECKS }
const file = path.resolve('web-agent-testers/diagnostics/profile-regression-results.json')
fs.writeFileSync(file, JSON.stringify(out, null, 2))
console.log(`\nREGRESSION ${passed}/${CHECKS.length} passed; failed=${failed.length}; wrote ${file}`)
if (failed.length) process.exit(1)
