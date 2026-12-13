# Project Runbook

Last reviewed: 2026-12-13
Owner: project maintainers and authorized AI assistants

## Scope

This runbook covers repeatable local operations for `browser-automation-workflow`:

- dependency installation
- Codex skill installation
- browser session setup through CBS
- ChatGPT and Gemini browser workflow execution
- smoke tests and artifact validation
- failure handling boundaries

It does not cover product-specific content, final slide composition, account login automation, credential handling, payment flows, or administrative account changes.

## Safety rules

- Do not store cookies, tokens, passwords, API keys, private keys, one-time codes, full session config contents, or sensitive screenshot contents in this file, memory docs, Nowledge Memory, or chat.
- Treat browser profiles, session configs, screenshots, downloaded artifacts, and CDP endpoints as potentially sensitive local data.
- Ask the operator to log in manually when a site requires login.
- Do not automate login, account recovery, payment, identity verification, admin-account changes, or credential extraction unless the user explicitly authorizes the exact scope.
- Verify current branch and worktree state before editing or committing.
- Do not claim success from console text alone. Validate artifacts.

## Environment map

| Environment or system | Purpose | Configuration location | Access or safety note |
|---|---|---|---|
| Local repo | Workflow source, scripts, and bundled skills | `D:\projects\browser-automation-workflow` | Check Git status before changes. |
| Node.js dependencies | Playwright, CBS workflow helpers | `package.json`, `package-lock.json` | Use repo scripts; avoid hidden global CDP assumptions. |
| AI work browser | Logged-in browser session for ChatGPT/Gemini | Shared launcher when configured; otherwise CBS / CDP setup, normally port `9232` | Login is manual; profile/session contents are sensitive. |
| ChatGPT web | Browser-based image generation | Existing logged-in work browser | Do not automate credentials. |
| Gemini web | Browser-based image generation and Drive references | Existing logged-in work browser | Generation and download success are separate. |
| Google Drive picker | Optional reference image insertion | Gemini browser workflow | Do not store private Drive URLs or access tokens. |

## Routine procedures

### Install dependencies

For a clean classroom checkout use `npm ci --omit=dev`, then `npm run skills:install -- --skill ai-work-browser` and `npm run browser:check`. The check is offline and does not instantiate the store or acquire a lease. Restart Codex and verify the requested page separately. Test with `node --test scripts/tests/browser-check.test.js`.

Purpose: prepare local scripts and workflow dependencies.

Prerequisites:

- Node.js and npm are available.
- Current directory is `D:\projects\browser-automation-workflow`.

Steps:

1. Run `npm install`.
2. Run `npm run check`.

Validation:

- `npm run check` exits successfully.
- `package-lock.json` changes only when dependency updates are intentional.

Escalation:

- Stop if install prompts for credentials or writes unexpected global configuration.

### Install or update bundled Codex skills

Purpose: make this repo's browser workflow skills available to Codex.

Steps:

1. Run `npm run skills:install`.
2. If replacing ordinary installed directories is intentional, run `npm run skills:install:force`. The installer refuses to replace linked directories or Windows junctions; update their source directories instead.
3. Restart Codex after installation or update.

Validation:

- The installed skill names are available in Codex:
  - `ai-work-browser`
  - `chatgpt-image-batch`
  - `gemini-image-workflow`

Escalation:

- Stop if the target skill directory is ambiguous or if overwriting user-modified installed skills was not authorized.

### Prepare a work browser session

#### 背景執行與前景授權（2026-10-13）

可攜管理器預設在背景建頁。Windows 可在未啟動時以不啟用視窗的方式開啟 Chrome，其他平台須先有瀏覽器視窗。只有使用者明確要求顯示時才在當次呼叫傳入 `--foreground`。共用啟動器依各機器的設定與規則執行。

本機下游 Node 腳本使用 `node D:/ai-browser/run-background.cjs --lease-id <本次占用> <腳本絕對路徑> <腳本參數>`；worker 登記後才開始操作，入口續約並在 worker 退出後釋放占用。舊腳本若含前景指令會失敗停止，不能以裸 Node 規避。可攜 workflow 的工作階段已內建 Playwright 保護。

`npm run test:browser-background` 檢查拒絕前景、背景建頁、無視窗及冷啟動停點；`D:/ai-browser/tests/cold-launch.test.ps1` 使用 mock，不啟動 Chrome。實機測試須取得空閒已登記實例後，執行 `D:/ai-browser/tests/background-live.ps1`，只操作空白頁並記錄前景 HWND 取樣、原頁籤、背景點擊及截圖結果；截圖逾時不得改用前景。

本機背景保護模組的來源為 `lib/ai-work-browser/background-policy.js`，更新後同步部署至 `D:/ai-browser/background-policy.cjs` 及 cdp-safe-client 套件的 `background-policy.js`，核對 SHA-256。保護入口不是 OS 沙箱，直接 CDP、其他語言、子程序及網站原生彈窗仍需個別檢查，不能宣稱可攔截任意程式。

#### Portable optional clones (2026-10-03)

On machines without a configured shared launcher, use `npm run browser:manage -- init`, or `init --session-file <existing-CBS-config>` when upgrading. The manager adopts only the profile path and endpoint; it does not migrate cookies or delete the existing session config. Default mode has one instance, with conversation exclusion even before clones are enabled.

The installed skill points to its runtime repo in `references/runtime-location.md`. Follow its [clone setup reference](../skills/ai-work-browser/references/clones.md) for explicit activation, setup protection, per-thread acquisition and release. `enable` registers one setup-only clone; `ready` allows allocation after manual setup. `disable` stops new clone allocations and drains existing work without deleting profiles. Updates to installed skills leave browser state outside the repo untouched.

Prefer `npm run browser:run -- --workflow <workflow> -- <workflow-arguments>` for portable managed work. It registers the actual worker PID before allowing CDP, sets the exact page target, renews every 30 seconds and releases after worker exit. Do not supply a conflicting CDP URL/session file. Legacy direct workflow commands retain endpoint-scoped mutual exclusion but do not replace conversation leases. A machine-specific shared launcher remains authoritative on machines that have one.

Validation: `npm run test:browser-manager`, `npm run check`, and the existing prompt/step smoke tests. Node 22.13+ is required; validated runtime is Node 24.14.0 on Windows with PowerShell 7. Node's built-in SQLite still emits an experimental warning on this runtime. Linux/macOS logic is present but has not been validated on physical hosts. Live CDP verification uses a registered instance from the machine launcher and checks profile/target only, without creating an unregistered profile or submitting a website request.

Persistent downloads must not use Browser/Page `setDownloadBehavior`, including framework wrappers or enabling download events. Preserve the original download history and native click-to-open behavior. Tests inspect the new adapter's CDP command set; live smoke does not change download handling.

Purpose: expose an already logged-in browser to Playwright through CDP.

Steps:

1. If the machine has a configured `ai-browser-launch`, run `ai-browser-launch` and `ai-browser-launch -Status`. Otherwise, from this repo run one of:
   - `npm run browser:init -- --app chatgpt --browser chrome --port 9232 --yes`
   - `npm run browser:init -- --app gemini --browser chrome --port 9232 --yes`
2. Ask the operator to log in manually if needed.
3. Confirm the endpoint:
   - `npm run browser:status -- --ports 9232`
4. Set the local session variable in the current shell:
   - `$env:CDP_URL = "http://127.0.0.1:9232"`

Validation:

- `browser:status` reports the selected port.
- Playwright can connect through CDP.
- The relevant site is open and logged in in the browser tied to that port.
- Download and extension settings pass the checks below when the workflow needs them.

Escalation:

- Stop if the browser is not under the expected local port.
- Stop if login or account verification is required; the operator must handle it.

### Verify downloads and extensions

Purpose: ensure the active persistent browser can save files to the current user's Downloads folder and permits extensions.

Steps:

1. Confirm the active browser and profile with `ai-browser-launch -Status -Json` when the shared launcher is configured. On other machines, inspect the profile reported by `browser:status`. Do not create another profile just to change these settings.
2. In that browser, open `chrome://settings/downloads`. Check that the download location is the user's Downloads folder and that downloads are allowed. Decide whether the “ask where to save each file” setting suits the workflow; unattended downloads require it off.
3. Open `chrome://extensions` and `chrome://policy`. Confirm extensions are enabled and no install-blocking policy applies. If an extension is actually needed, verify its install button is available before running that workflow.
4. For a download-dependent workflow, download a harmless test file and confirm that it appears in the expected Downloads folder. Remove the test file afterward.

Validation:

- The checked profile is the profile used by the workflow's CDP endpoint.
- The test download lands in the user's Downloads folder without a blocking prompt.
- Extension installation is available in the active browser; no extension needs to be installed solely for this check.

If any check fails, fix the local launcher or Chrome profile settings and repeat the check before running the dependent workflow. Keep machine-specific paths and profile routing outside this repo.

### Run repository checks

Purpose: validate scripts and repo consistency after code or docs changes.

Steps:

1. Run `npm run check`.
2. If scripts changed, run the relevant smoke test:
   - `npm run browser:smoke`
   - `npm run chatgpt:image-mode-smoke -- --cdp-url http://127.0.0.1:9232 --trials 3`

Validation:

- Checks exit successfully.
- Smoke-test artifacts or logs support the result.

Escalation:

- If the smoke test requires a logged-in browser and the operator has not prepared it, stop and ask for browser setup instead of guessing.

### Run ChatGPT image batch

Purpose: generate images through ChatGPT web in a logged-in work browser.

Prerequisites:

- CDP endpoint is confirmed.
- ChatGPT is logged in manually.
- Prompt text is stored in UTF-8 `.txt` files.
- Each prompt file already contains every output-specific layout, brand, mascot, and overlay rule needed for that image. The generic runner does not inject product-specific rules.

Recommended deck mode:

```powershell
npm run chatgpt:image-batch -- --cdp-url $env:CDP_URL --prompt-dir <prompt-dir> --output-dir <output-dir> --output-prefix <prefix> --meta <output-dir>\run-meta.json
```

Recommended variant mode:

```powershell
npm run chatgpt:image-batch -- --cdp-url $env:CDP_URL --prompt-file <prompt-file> --count <n> --output-dir <output-dir> --output-prefix <prefix> --meta <output-dir>\run-meta.json
```

Multi-image probe only:

```powershell
npm run chatgpt:image-multi-mvp -- --cdp-url $env:CDP_URL --prompt-file <prompt-file> --expected-images <n> --output-dir <output-dir> --output-prefix <prefix> --meta <output-dir>\run-meta.json
```

Validation:

- Confirm each round records step checks for prompt fill, send acceptance, generation detection, and artifact validation.
- Check downloaded image files.
- Check nonzero byte sizes.
- Check metadata JSON.
- Check distinct SHA-256 hashes when uniqueness matters.
- Check that prompt files were used in the intended order.

Recovery:

- Before a prompt is accepted, recover the browser state and retry within the workflow limit.
- After verified send acceptance, keep the same request under observation or preserve failure evidence; do not automatically resend it.
- Do not retry indefinitely.
- Preserve metadata and artifacts from failed attempts.

### Run Gemini image sequence

Purpose: generate images through Gemini web in a logged-in work browser.

Prerequisites:

- CDP endpoint is confirmed.
- Gemini is logged in manually.
- Prompt text is stored in UTF-8 `.txt` files.

Recommended command:

```powershell
npm run gemini:image-sequence -- --cdp-url $env:CDP_URL --prompt-dir <prompt-dir> --output-dir <output-dir>
```

With Drive reference:

```powershell
npm run gemini:image-sequence -- --cdp-url $env:CDP_URL --prompt-dir <prompt-dir> --output-dir <output-dir> --drive-filename "<file>" --drive-tab starred
```

Validation:

- Confirm each result records step checks for prompt fill, send acceptance, generation detection, and artifact validation.
- Check metadata JSON.
- Check screenshots.
- Check generated-image download paths or fallback screenshot paths.
- Treat generation success and download success separately.

Recovery:

- Reconnect to CDP.
- Reopen a fresh Gemini chat.
- Re-enter image mode.
- Reopen Drive picker if needed.
- Do not retry indefinitely.

## Incident diagnosis

先依 [瀏覽器工作流程診斷與修正](browser-recovery.md) 分類網站與失敗原因。長期穩定系統優先沿用已驗證腳本，排查連線、登入、等待、資料、彈窗與擴充功能；頻繁變動的服務依目前頁面核對介面契約。兩者都不能僅因逾時認定改版。

原始檔取得與瀏覽器原生下載分開驗收；Windows「另存新檔」未完成時，不能將暫存檔另存算成原生下載完成。修正過程保留失敗、恢復、驗證與耗時紀錄，接續前先確認已完成操作，並遵守各 workflow 的重試及停止契約。

| Symptom | First checks | Confirmed fix or next action |
|---|---|---|
| Command lacks `--cdp-url` | Check whether `CDP_URL` is set and `browser:status` sees port 9232 | Confirm the browser session and pass explicit `--cdp-url`. |
| Chinese prompt corrupted | Check whether prompt was passed inline through PowerShell | Move prompt to UTF-8 file and use `--prompt-file` or `--prompt-dir`. |
| ChatGPT does not enter image mode | Check the current `新增檔案和更多內容` menu, `製作圖像` action, and `移除 製作圖像` chip; older UIs used `創作圖像` or `picture_v2` | Stop before sending when the selected action cannot be verified; run the no-send image-mode smoke check. |
| Another ChatGPT workflow owns the browser | Check the conflicting process ID reported by the browser lease | Wait for that workflow to finish; never run two jobs against the shared profile. |
| A downloaded image belongs to another conversation | Check whether the latest visible user message still matches the accepted prompt; the URL may change during normal conversation creation | Mark a mismatched run failed as `CHATGPT_CONVERSATION_DRIFT`; keep the image only as diagnostic evidence. |
| Prompt is visible but generation wait continues | Check prompt-fill and send-acceptance evidence separately | Require composer clear plus a matching new user message; fail within the short send timeout. |
| ChatGPT returns too few images | Check mode, prompt shape, `--min-images`, and metadata | Use `--prompt-dir` for exact order; use multi-image probe only as evidence. |
| ChatGPT reports image failure but shows a PNG/JPEG/WebP file card | Inspect the assistant card and download button; a card label alone is insufficient | Validate the image bytes, mark the run failed, preserve the partial result, and stop before the next batch prompt. Do not resend an accepted prompt. |
| Gemini generation succeeds but no download appears | Check screenshots and metadata before declaring failure | Treat as export/download issue; use screenshot fallback or manual download. |
| Drive picker action misses | Check iframe/picker scope and tab selection | Scope selectors to picker frame and selected Drive tab. |

## Maintenance

Update this runbook when a repeatable workflow, CDP/session setup path, installed skill behavior, output contract, UI selector strategy, or failure recovery path changes. Record major dated changes in `docs/OPERATIONS_LOG.md` and durable project decisions in `docs/PROJECT_MEMORY.md`.
