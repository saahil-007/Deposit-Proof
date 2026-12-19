import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { verifyChain } from '../../shared/hashchain.ts';
import { createApp } from '../app.ts';
import { loadConfig } from '../config/env.ts';
import { getAllLedgerEntries } from '../services/ledger.service.ts';
import { getTestDatabase } from './helpers/testDb.ts';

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

async function startTestServer() {
  const config = loadConfig({
    disableRateLimit: true,
    jwtSecret: 'test-jwt-secret-000000000000000000000000',
    receiptSecret: 'test-receipt-secret-000000000000000000',
  });
  const db = await getTestDatabase(config);
  const app = createApp({ db, config });
  const server = http.createServer(app);
  return new Promise<{ baseUrl: string; db: typeof db; close: () => Promise<void> }>((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address() as { port: number };
      resolve({
        baseUrl: `http://127.0.0.1:${addr.port}`,
        db,
        close: () =>
          new Promise((resClose) => {
            server.close(async () => {
              await db.close();
              resClose();
            });
          }),
      });
    });
  });
}

test('Module 1 integration (MongoDB): auth, flat creation, invite lifecycle, T-7 non-member 404, T-16 invite reuse, NoSQL operator sanitization', async () => {
  const srv = await startTestServer();
  try {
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

    // NoSQL operator injection payload rejected
    const noSqlInjection = await requestJson(srv.baseUrl, 'POST', '/api/auth/login', {
      body: { email: { $ne: '' }, password: 'password123' },
    });
    assert.equal(noSqlInjection.status, 400);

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

    // T-7: non-member receives 404
    const nonMemberGet = await requestJson(srv.baseUrl, 'GET', `/api/flats/${flatId}`, {
      cookies: strangerCookies,
    });
    assert.equal(nonMemberGet.status, 404);

    // Generate invite, regenerate (old token becomes invalid)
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

    // Creator accepting their own invite is rejected with 409
    const creatorAcceptRes = await requestJson(
      srv.baseUrl,
      'POST',
      `/api/invites/${activeToken}/accept`,
      { cookies: tenantCookies },
    );
    assert.equal(creatorAcceptRes.status, 409);

    // Accept invite as landlord -> transitions to MOVE_IN_OPEN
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

    // Idempotent retry by the joined landlord returns 200 without duplicating ledger entries
    const retryAcceptRes = await requestJson(
      srv.baseUrl,
      'POST',
      `/api/invites/${activeToken}/accept`,
      { cookies: landlordCookies },
    );
    assert.equal(retryAcceptRes.status, 200);
    assert.equal(retryAcceptRes.body.data.flat.status, 'MOVE_IN_OPEN');
    assert.equal(retryAcceptRes.body.data.flat.chainHead.seq, 2);

    // T-16: Reusing used invite as another user fails with 409
    const reuseRes = await requestJson(
      srv.baseUrl,
      'POST',
      `/api/invites/${activeToken}/accept`,
      { cookies: strangerCookies },
    );
    assert.equal(reuseRes.status, 409);

    // Verify ledger chain integrity
    const entries = await getAllLedgerEntries(srv.db, flatId);
    assert.equal(entries.length, 2);
    const check = verifyChain(entries, {
      seq: acceptRes.body.data.flat.chainHead.seq,
      hash: acceptRes.body.data.flat.chainHead.hash,
    });
    assert.equal(check.valid, true);
  } finally {
    await srv.close();
  }
});

test('Security & resilience: WriteConflict retry/409 mapping, malformed JSON 400, route param validation, and Sec-Fetch-Site CSRF guard', async () => {
  const srv = await startTestServer();
  try {
    const tReg = await requestJson(srv.baseUrl, 'POST', '/api/auth/register', {
      body: { name: 'Tenant Sec', email: 'tenant-sec@example.com', password: 'password123' },
    });
    const lReg = await requestJson(srv.baseUrl, 'POST', '/api/auth/register', {
      body: { name: 'Landlord Sec', email: 'landlord-sec@example.com', password: 'password123' },
    });
    assert.equal(tReg.status, 201);
    assert.equal(lReg.status, 201);

    // Malformed JSON returns 400 VALIDATION_ERROR (never 500)
    const malformedRes = await fetch(`${srv.baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{"email": "bad',
    });
    assert.equal(malformedRes.status, 400);

    // Invalid param formats return 400 VALIDATION_ERROR
    const badFlatId = await requestJson(srv.baseUrl, 'GET', '/api/flats/bad!', {
      cookies: tReg.cookies,
    });
    assert.equal(badFlatId.status, 400);

    const badToken = await requestJson(srv.baseUrl, 'GET', '/api/invites/short');
    assert.equal(badToken.status, 400);

    // NoSQL operator injection in query string rejected cleanly
    const badQuery = await requestJson(srv.baseUrl, 'GET', '/api/flats?status[$ne]=DRAFT', {
      cookies: tReg.cookies,
    });
    assert.equal(badQuery.status, 400);

    // Sec-Fetch-Site: cross-site on cookie-authenticated mutation is rejected with 403
    const crossSiteRes = await fetch(`${srv.baseUrl}/api/flats`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: tReg.cookies.join('; '),
        'Sec-Fetch-Site': 'cross-site',
      },
      body: JSON.stringify({
        title: 'Cross Site Flat',
        address: '123 Cross Site Road, Mumbai',
        tenancyStartDate: '2026-01-15',
        depositAmountPaise: 5000000,
        creatorRole: 'tenant',
      }),
    });
    assert.equal(crossSiteRes.status, 403);

    // Create a flat & invite, then inject a transient MongoDB WriteConflict (code 112) on first attempt
    const createFlatRes = await requestJson(srv.baseUrl, 'POST', '/api/flats', {
      cookies: tReg.cookies,
      body: {
        title: 'Flat 8C, Resilience Heights',
        address: '12 MG Road, Pune',
        tenancyStartDate: '2026-03-01',
        depositAmountPaise: 9000000,
        creatorRole: 'tenant',
      },
    });
    assert.equal(createFlatRes.status, 201);
    const flatId = createFlatRes.body.data.flat.id as string;

    const inv = await requestJson(srv.baseUrl, 'POST', `/api/flats/${flatId}/invite`, {
      cookies: tReg.cookies,
    });
    const token = inv.body.data.invite.token as string;

    const origInsert = srv.db.ledgerEntries.insertOne.bind(srv.db.ledgerEntries);
    let failCount = 1;
    srv.db.ledgerEntries.insertOne = async (doc, session) => {
      if (failCount > 0) {
        failCount -= 1;
        const conflict = new Error('WriteConflict error: this operation conflicted with another operation.');
        (conflict as { code?: number }).code = 112;
        throw conflict;
      }
      return origInsert(doc, session);
    };

    const acceptAfterTransient = await requestJson(
      srv.baseUrl,
      'POST',
      `/api/invites/${token}/accept`,
      { cookies: lReg.cookies },
    );
    assert.equal(acceptAfterTransient.status, 200);
    assert.equal(acceptAfterTransient.body.data.flat.status, 'MOVE_IN_OPEN');

    // Exhausted WriteConflict returns 409 CONFLICT (never 500)
    srv.db.ledgerEntries.insertOne = async () => {
      const conflict = new Error('WriteConflict error: persistent conflict');
      (conflict as { code?: number }).code = 112;
      throw conflict;
    };
    const exhaustedRes = await requestJson(srv.baseUrl, 'POST', '/api/flats', {
      cookies: tReg.cookies,
      body: {
        title: 'Flat 9D, Conflict Towers',
        address: '15 MG Road, Pune',
        tenancyStartDate: '2026-03-01',
        depositAmountPaise: 9000000,
        creatorRole: 'tenant',
      },
    });
    assert.equal(exhaustedRes.status, 409);
    srv.db.ledgerEntries.insertOne = origInsert;
  } finally {
    await srv.close();
  }
});
