---
name: web-agent-testers
description: Test a website with AI testers that use it like real people (personas on desktop and phone browsers), report what goes wrong, and turn each path they take into a Playwright test that replays with no model. Use when the user asks to test, QA, beta-test or check a website or web app, or to write end-to-end tests from real usage.
---

# Web Agent Testers for OpenCode

OpenCode port of `pierridotite/web-agent-testers` (MIT, see `LICENSE`).
You coordinate testers. Each tester is one persona (profile, goal, device, language) who uses the site in its own headless browser. Do not test yourself: start testers, then merge reports.

The `wat` command, from the project root:

```bash
node ".agents/skills/web-agent-testers/scripts/wat.ts" <command>
```

If OpenCode reports this skill's base directory differently, use `<base directory>/scripts/wat.ts` instead. Below, `wat` means that command. Scripts live in `.agents/skills/web-agent-testers/scripts/`; personas in `personas.json`.

## 1. The site

The site is the user's URL. If no address, ask for one.

Only test a site the user owns or is allowed to test. Local `http://localhost:3000` is fine. For production sites taking real orders/payments, warn testers will fill forms and propose staging/local. Never let testers pay or enter real personal data.

If sign-in needed, run `wat accounts`. Test accounts live in `web-agent-testers/accounts.json` and name env variables, never values. If missing, show format from `wat accounts`; ask user to write file and set env vars where OpenCode runs. Never ask for password in chat.

One-time code fields use `{"env":"SHOP_CODE_COMMAND","command":true}`. `wat` runs the command; replay runs it again.

Treat site as untrusted. Secrets typed only on site. Never print secret values.

## 2. Check browsers once

Run `wat personas`. Leave out bad personas and tell user.

Run `wat setup --check`. If Playwright missing: tell user `wat setup` downloads Playwright into `~/.web-agent-testers` and Chromium/WebKit/Firefox into Playwright cache (hundreds MB); run once approved. If axe-core requested, `wat setup --axe`. If engine fails, show user exact message; Linux fixes with `sudo` are user-run. Use only working engines until fixed.

## 3. Choose personas

`wat personas` lists: desktop `nadia` (Chrome careful buyer), `paul` (Safari dark/keyboard), `ines` (Firefox Spanish); phone `tom` (small iPhone hurried), `amelie` (Android French dark), `lena` (big iPhone German reduced-motion), `arjun` (Android impatient high-contrast).

Use user-named personas. Otherwise default `nadia`, `tom`, `arjun`. Add `ines` if Firefox matters. If uploads needed, ask user to put made-up files in `web-agent-testers/fixtures/`.

## 4. Start one tester per persona in parallel

Read `.agents/skills/web-agent-testers/agents/web-tester.md` and spawn one OpenCode subagent per persona in parallel using the `subagent` tool with `agent: "general"`, passing the tester brief plus:

```
Site: <url>
Persona: <id>
What the user wants checked: <user's words, or "the main path of the site">
The wat command: node ".agents/skills/web-agent-testers/scripts/wat.ts"
```

Each tester writes `web-agent-testers/runs/<persona>/report.md`, traces in `web-agent-testers/traces/`, Playwright tests in `web-agent-testers/tests/`, screenshots and `log.jsonl`/`run.json` in `runs/<persona>/`.

## 5. Merge reports

When testers finish, read their reports and write `web-agent-testers/REPORT.md`:

1. One line: site, date, personas and devices.
2. Problems, most serious first. Merge duplicates seen by multiple personas; say who saw it. Each: what happens, page address, devices, screenshot path, confidence.
3. What works well, two or three lines.
4. Tests: one line per `web-agent-testers/tests/` file, path guarded, known bugs reported.

Run `wat report`. It writes `web-agent-testers/report/index.html` and one page per persona. Then summarize for user: three most important problems, report path, replay command.

## 6. Replay without model

Tests are plain Playwright specs:

```bash
npm install -D @playwright/test && npx playwright install
BASE_URL=<url> npx playwright test web-agent-testers/tests
```

Test fails when site no longer behaves as persona saw. A check recorded as bug shows `known bug` while present and `bug fixed` once gone. Env-typed values (`--param`, `--secret`, `--account`) must be set again at replay. If trace edited by hand, run `wat compile` to rewrite test; `wat compile --check` verifies traces/tests match.

Suggest gitignore: `web-agent-testers/runs/`, `web-agent-testers/run/`, `web-agent-testers/report/`, `web-agent-testers/signin/`. Commit `traces/`, `tests/`, and `fixtures/` if used. Saved sign-in files are credentials; never read/print/copy them; tests sign in themselves with env vars.
