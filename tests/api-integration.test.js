const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');

process.env.NODE_ENV = 'test';
const { app } = require('../server');

async function withTestServer(fn) {
  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;
  try {
    await fn(baseUrl);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
}

test('protected admin and device endpoints reject unauthenticated callers with 401', async () => {
  await withTestServer(async (baseUrl) => {
    const protectedPaths = [
      '/api/auth/me',
      '/api/devices',
      '/api/devices/me',
      '/api/devices/00000000-0000-0000-0000-000000000001/logs',
      '/api/sessions/active',
      '/api/admin/dashboard',
      '/api/logs/connections',
    ];

    for (const p of protectedPaths) {
      const res = await fetch(`${baseUrl}${p}`);
      assert.equal(res.status, 401, `Expected 401 for ${p}, got ${res.status}`);
    }

    const protectedMutations = [
      ['POST', '/api/devices'],
      ['POST', '/api/devices/00000000-0000-0000-0000-000000000001/command'],
      ['PATCH', '/api/devices/00000000-0000-0000-0000-000000000001'],
      ['DELETE', '/api/devices/me/activity'],
      ['DELETE', '/api/devices/00000000-0000-0000-0000-000000000001/logs'],
      ['DELETE', '/api/sessions/00000000-0000-0000-0000-000000000001'],
      ['DELETE', '/api/logs/connections/00000000-0000-0000-0000-000000000001'],
      ['DELETE', '/api/logs/security/00000000-0000-0000-0000-000000000001'],
    ];

    for (const [method, p] of protectedMutations) {
      const res = await fetch(`${baseUrl}${p}`, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: method === 'DELETE' ? undefined : JSON.stringify({}),
      });
      assert.equal(res.status, 401, `Expected 401 for ${method} ${p}, got ${res.status}`);
    }
  });
});

test('backend source, prisma schema, and .env are never served statically', async () => {
  await withTestServer(async (baseUrl) => {
    const sensitivePaths = ['/src/config/env.js', '/prisma/schema.prisma', '/.env', '/server.js'];
    for (const p of sensitivePaths) {
      const res = await fetch(`${baseUrl}${p}`);
      assert.notEqual(res.status, 200, `Sensitive file ${p} must not be exposed`);
    }

    const loginRes = await fetch(`${baseUrl}/login.html`);
    assert.equal(loginRes.status, 200);
  });
});
