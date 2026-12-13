'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { check } = require('../browser-check');

const ready = { platform: 'win32', version: '22.13.0', powershell: () => '7\r\n',
  chrome: () => process.execPath, skills: path.resolve(__dirname, '../../skills'), runtime: () => {} };

test('preflight never claims a browser was tested', () => {
  const result = check(ready);
  assert.equal(result.ok, true);
  assert.equal(result.browserTested, false);
});
test('collect failures and reject unresolved Chrome fallback names', () => {
  const result = check({ ...ready, version: '22.12.0', powershell: () => { throw Error(); },
    chrome: () => 'chrome', skills: __dirname });
  assert.equal(result.ok, false);
  assert.equal(result.issues.length, 4);
});
test('missing dependencies can be reported before installing anything', () => {
  assert.equal(check({ ...ready, runtime: () => { throw Error(); } }).ok, false);
});
