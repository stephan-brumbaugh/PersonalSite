'use strict';
// Starts the server on a spare port with an empty data folder and checks the main routes.
// Run with: npm test
const { spawn } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const assert = require('assert');

const PORT = 18000 + Math.floor(Math.random() * 1000);
const DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'site-test-'));
const PASS = 'smoke-test-password';
const B = `http://127.0.0.1:${PORT}`;

const server = spawn(process.execPath, [path.join(__dirname, '..', 'server.js')], {
  env: { ...process.env, PORT: String(PORT), DATA_DIR: DATA, ADMIN_PASSWORD: PASS, SECURE_COOKIE: 'false', PHOTO365_SYNC_MINUTES: '0' },
  stdio: ['ignore', 'pipe', 'inherit']
});

async function waitUp() {
  for (let i = 0; i < 50; i++) {
    try { const r = await fetch(B + '/api/session'); if (r.ok) return; } catch (e) {}
    await new Promise(r => setTimeout(r, 100));
  }
  throw new Error('server did not start');
}

(async () => {
  await waitUp();
  let r = await fetch(B + '/'); assert.strictEqual(r.status, 200, 'site');
  r = await fetch(B + '/admin/'); assert.strictEqual(r.status, 200, 'admin');
  r = await fetch(B + '/resume.html', { redirect: 'manual' });
  assert.strictEqual(r.headers.get('location'), '/#/resume', 'old resume link forwards');
  r = await fetch(B + '/photo365', { redirect: 'manual' });
  assert.strictEqual(r.headers.get('location'), '/photo365/', 'Photo365 app address keeps its trailing slash');
  r = await fetch(B + '/api/content'); assert.strictEqual(r.status, 200, 'content');
  const c = await r.json();
  assert.ok(c.settings && c.settings.name, 'seed loaded');
  r = await fetch(B + '/api/admin/content'); assert.strictEqual(r.status, 401, 'admin needs sign-in');
  r = await fetch(B + '/api/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ password: 'wrong' }) });
  assert.strictEqual(r.status, 401, 'wrong password refused');
  r = await fetch(B + '/api/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ password: PASS }) });
  assert.strictEqual(r.status, 200, 'login');
  const cookie = (r.headers.get('set-cookie') || '').split(';')[0];
  r = await fetch(B + '/api/admin/collection/links', { method: 'PUT', headers: { Cookie: cookie, 'Content-Type': 'application/json' }, body: '[]' });
  assert.strictEqual(r.status, 403, 'write without X-Admin header refused');
  r = await fetch(B + '/api/admin/collection/links', { method: 'PUT', headers: { Cookie: cookie, 'X-Admin': '1', 'Content-Type': 'application/json' }, body: JSON.stringify([{ label: 'GitHub', url: 'https://github.com/x' }]) });
  assert.strictEqual(r.status, 200, 'save links');
  r = await fetch(B + '/api/content'); assert.strictEqual((await r.json()).links[0].label, 'GitHub', 'saved links are public');
  assert.ok(fs.existsSync(path.join(DATA, 'content.json')), 'content.json written');
  console.log('smoke test passed');
})().catch(e => { console.error('smoke test FAILED:', e.message); process.exitCode = 1; })
  .finally(() => { server.kill(); fs.rmSync(DATA, { recursive: true, force: true }); });
