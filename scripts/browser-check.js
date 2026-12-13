'use strict';
// Preflight the portable manager without opening Chrome or constructing BrowserStore.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createRequire } = require('node:module');
const { execFileSync } = require('node:child_process');

function check({
  version = process.versions.node, platform = process.platform,
  skills = path.join(process.env.CODEX_HOME || path.join(os.homedir(), '.codex'), 'skills'),
  powershell = () => execFileSync('pwsh', ['-NoProfile', '-NonInteractive', '-Command',
    '$PSVersionTable.PSVersion.Major'], { windowsHide: true, encoding: 'utf8', timeout: 5000 }),
  chrome = () => createRequire(require.resolve('cbs-workflows'))('cdp-tools').findBrowserExecutable('chrome'),
  runtime = () => { require('../lib/ai-work-browser/store'); require('../lib/ai-work-browser/runtime'); },
} = {}) {
  const issues = [];
  const [major, minor] = version.split('.').map(Number);
  if (!(major > 22 || (major === 22 && minor >= 13))) issues.push('需要 Node.js 22.13.0 以上。');
  if (platform === 'win32') {
    let available = false;
    try { available = Number(powershell()) >= 7; } catch { /* report below */ }
    if (!available) issues.push('無法使用 PowerShell 7，請確認 pwsh。');
  }
  try {
    runtime();
    const executable = chrome();
    if (!path.isAbsolute(executable) || !fs.statSync(executable, { throwIfNoEntry: false })?.isFile()) {
      issues.push('找不到 Chrome 執行檔，請確認安裝位置。');
    }
  } catch {
    issues.push('無法載入管理器或查找 Chrome，請檢查 Node.js、SQLite 與 npm 相依套件。');
  }
  const skill = path.join(skills, 'ai-work-browser', 'SKILL.md');
  if (!fs.statSync(skill, { throwIfNoEntry: false })?.isFile()) {
    issues.push('找不到 ai-work-browser 技能，請核對技能目錄或單獨安裝。');
  }
  return { ok: issues.length === 0, issues, browserTested: false,
    note: '僅檢查公開管理器的前置條件。尚未驗證技能載入、瀏覽器啟動、登入或下載。' };
}

if (require.main === module) {
  const result = check();
  console.log(JSON.stringify(result, null, 2));
  if (!result.ok) process.exitCode = 1;
}
module.exports = { check };
