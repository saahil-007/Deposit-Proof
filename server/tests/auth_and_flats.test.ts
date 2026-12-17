import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { verifyChain } from '../../src/lib/hashchain.ts';
import { createApp } from '../app.ts';
import { openDatabase } from '../config/db.ts';
import { loadConfig } from '../config/env.ts';
import { getAllLedgerEntries } from '../services/ledger.service.ts';

interface HttpResult {
  status: number;
  body: Record<string, any>;
  cookies: string[];
}

async function requestJson(
  baseUrl: string,
  method: string,
  path: string,
  options: { body?: unknown; cookies?: string[] } = {},
): Promise<HttpResult> {
  const res = await fetch(`${baseUrl}${path}`, {
    method,
    headers: {
      ...(options.body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      ...(options.cookies && options.cookies.length > 0
        ? { Cookie: options.cookies.join('; ') }
        : {}),
    },
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });

  const setCookies =
    typeof res.headers.getSetCookie === 'function' ? res.headers.getSetCookie() : [];
  const nextCookies = setCookies.map((c) => c.split(';')[0]);
  const text = await res.text();
  const parsed = text ? (JSON.parse(text) as Record<string, any>) : {};

  return {
    status: res.status,
    body: parsed,
    cookies: nextCookies,
  };
}

function startTestServer() {
  const db = openDatabase(':memory:');
  const config = loadConfig({
    dbPath: ':memory:',
    disableRateLimit: true,
    jwtSecret: 'test-jwt-secret-000000000000000000000000',
    receiptSecret: 'test-receipt-secret-000000000000000000',
  });
  const app = createApp({ db, config });
  const server = http.createServer(app);
  return new Promise<{ baseUrl: string; db: ReturnType<typeof openDatabase>; close: () => Promise<void> }>(
    (resolve) => {
      server.listen(0, '127.0.0.1', () => {
        const addr = server.address() as { port: number };
        resolve({
          baseUrl: `http://127.0.0.1:${addr.port}`,
          db,
          close: () =>
            new Promise((resClose) => {
              server.close(() => {
                db.close();
                resClose();
              });
            }),
        });
      });
    },
  );
}

test('Module 1 integration: auth, flat creation, invite lifecycle, T-7 non-member 404, T-14 immutability, T-16 invite reuse', async () => {
  const srv = await startTestServer();
  try {
    // 1. Register tenant & landlord + duplicate email check
    const regTenant = await requestJson(srv.baseUrl, 'POST', '/api/auth/register', {
      body: { name: 'Aarav Mehta', email: 'aarav@example.com', password: 'password123' },
    });
    assert.equal(regTenant.status, 201);
    assert.equal(regTenant.body.data.user.email, 'aarav@example.com');
    const tenantCookies = regTenant.cookies;
    assert.ok(tenantCookies.length > 0);

    const dupReg = await requestJson(srv.baseUrl, 'POST', '/api/auth/register', {
      body: { name: 'Duplicate', email: 'AARAV@example.com', password: 'password123' },
    });
    assert.equal(dupReg.status, 409);

    const badLogin = await requestJson(srv.baseUrl, 'POST', '/api/auth/login', {
      body: { email: 'aarav@example.com', password: 'wrong-password' },
    });
    assert.equal(badLogin.status, 401);
    assert.equal(badLogin.body.error.message, 'Invalid email or password.');

    const regLandlord = await requestJson(srv.baseUrl, 'POST', '/api/auth/register', {
      body: { name: 'Priya Kulkarni', email: 'priya@example.com', password: 'password123' },
    });
    assert.equal(regLandlord.status, 201);
    const landlordCookies = regLandlord.cookies;

    const regStranger = await requestJson(srv.baseUrl, 'POST', '/api/auth/register', {
      body: { name: 'Stranger', email: 'stranger@example.com', password: 'password123' },
    });
    assert.equal(regStranger.status, 201);
    const strangerCookies = regStranger.cookies;

    // 2. Create flat as tenant
    const createFlatRes = await requestJson(srv.baseUrl, 'POST', '/api/flats', {
      cookies: tenantCookies,
      body: {
        title: 'Flat 12B, Sea View',
        address: 'Plot 14, Versova Link Road, Andheri West, Mumbai',
        tenancyStartDate: '2026-01-15',
        depositAmountPaise: 15000000,
        creatorRole: 'tenant',
      },
    });
    assert.equal(createFlatRes.status, 201);
    const flatId = createFlatRes.body.data.flat.id as string;
    assert.equal(createFlatRes.body.data.flat.status, 'DRAFT');
    assert.equal(createFlatRes.body.data.flat.chainHead.seq, 1);

    // 3. T-7: non-member receives 404
    const nonMemberGet = await requestJson(srv.baseUrl, 'GET', `/api/flats/${flatId}`, {
      cookies: strangerCookies,
    });
    assert.equal(nonMemberGet.status, 404);

    // 4. Generate invite, regenerate (old token becomes invalid)
    const inv1 = await requestJson(srv.baseUrl, 'POST', `/api/flats/${flatId}/invite`, {
      cookies: tenantCookies,
    });
    assert.equal(inv1.status, 201);
    const oldToken = inv1.body.data.invite.token as string;

    const inv2 = await requestJson(srv.baseUrl, 'POST', `/api/flats/${flatId}/invite`, {
      cookies: tenantCookies,
    });
    assert.equal(inv2.status, 201);
    const activeToken = inv2.body.data.invite.token as string;
    assert.notEqual(oldToken, activeToken);

    const oldPreview = await requestJson(srv.baseUrl, 'GET', `/api/invites/${oldToken}`);
    assert.equal(oldPreview.status, 404);

    const activePreview = await requestJson(srv.baseUrl, 'GET', `/api/invites/${activeToken}`);
    assert.equal(activePreview.status, 200);
    assert.equal(activePreview.body.data.invite.inviteRole, 'landlord');

    // 5. Accept invite as landlord -> transitions to MOVE_IN_OPEN
    const acceptRes = await requestJson(
      srv.baseUrl,
      'POST',
      `/api/invites/${activeToken}/accept`,
      { cookies: landlordCookies },
    );
    assert.equal(acceptRes.status, 200);
    assert.equal(acceptRes.body.data.flat.status, 'MOVE_IN_OPEN');
    assert.equal(acceptRes.body.data.flat.chainHead.seq, 2);
    assert.equal(acceptRes.body.data.flat.members.length, 2);

    // 6. T-16: Reusing used invite fails
    const reuseRes = await requestJson(
      srv.baseUrl,
      'POST',
      `/api/invites/${activeToken}/accept`,
      { cookies: strangerCookies },
    );
    assert.equal(reuseRes.status, 409);

    // 7. Verify ledger chain integrity
    const entries = getAllLedgerEntries(srv.db, flatId);
    assert.equal(entries.length, 2);
    const check = verifyChain(entries, {
      seq: acceptRes.body.data.flat.chainHead.seq,
      hash: acceptRes.body.data.flat.chainHead.hash,
    });
    assert.equal(check.valid, true);

    // 8. T-14: Direct SQL UPDATE/DELETE on ledger_entries rejected by triggers
    assert.throws(() => {
      srv.db.prepare("UPDATE ledger_entries SET actor_role = 'system' WHERE seq = 1").run();
    }, /append-only/);
    assert.throws(() => {
      srv.db.prepare('DELETE FROM ledger_entries WHERE seq = 1').run();
    }, /append-only/);
  } finally {
    await srv.close();
  }
});
