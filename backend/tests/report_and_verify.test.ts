import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { createApp } from '../app.ts';
import { loadConfig } from '../config/env.ts';
import { verifyReceiptSignature } from '../lib/crypto.ts';
import { getTestDatabase } from './helpers/testDb.ts';

async function requestJson(
  baseUrl: string,
  method: string,
  urlPath: string,
  options: { body?: unknown; cookies?: string[] } = {},
) {
  const res = await fetch(`${baseUrl}${urlPath}`, {
    method,
    headers: {
      ...(options.body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      ...(options.cookies?.length ? { Cookie: options.cookies.join('; ') } : {}),
    },
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });
  const setCookies =
    typeof res.headers.getSetCookie === 'function' ? res.headers.getSetCookie() : [];
  const cookies = setCookies.map((c) => c.split(';')[0]);
  const text = await res.text();
  return {
    status: res.status,
    body: text ? (JSON.parse(text) as Record<string, any>) : {},
    cookies,
  };
}

async function createModule3Server() {
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'dp-m3-'));
  const uploadDir = path.join(tmpDir, 'uploads');
  const config = loadConfig({
    uploadDir,
    disableRateLimit: true,
    jwtSecret: 'test-jwt-secret-000000000000000000000000',
    receiptSecret: 'test-receipt-secret-000000000000000000',
  });
  const db = await getTestDatabase(config);
  const app = createApp({ db, config });
  const server = http.createServer(app);
  return new Promise<{
    baseUrl: string;
    db: typeof db;
    config: typeof config;
    close: () => Promise<void>;
  }>((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address() as { port: number };
      resolve({
        baseUrl: `http://127.0.0.1:${addr.port}`,
        db,
        config,
        close: () =>
          new Promise((resClose) => {
            server.close(async () => {
              await db.close();
              await fs.rm(tmpDir, { recursive: true, force: true });
              resClose();
            });
          }),
      });
    });
  });
}

test('Module 3 (MongoDB): diff calculation, PDF & share link generation, zero-PII public verify (T-15, T-17, T-18, T-2)', async () => {
  const srv = await createModule3Server();
  try {
    const tenantEmail = 'secret-tenant-email@example.com';
    const landlordEmail = 'secret-landlord-email@example.com';
    const tenantName = 'Aarav PrivateName';
    const landlordName = 'Priya PrivateName';

    const tenantReg = await requestJson(srv.baseUrl, 'POST', '/api/auth/register', {
      body: { name: tenantName, email: tenantEmail, password: 'Password123!' },
    });
    const landlordReg = await requestJson(srv.baseUrl, 'POST', '/api/auth/register', {
      body: { name: landlordName, email: landlordEmail, password: 'Password123!' },
    });

    const created = await requestJson(srv.baseUrl, 'POST', '/api/flats', {
      cookies: tenantReg.cookies,
      body: {
        title: 'Flat 9A, Harmony Towers',
        address: 'Indiranagar, Bengaluru',
        tenancyStartDate: '2025-08-01',
        depositAmountPaise: 12000000,
        creatorRole: 'tenant',
      },
    });
    const flatId = created.body.data.flat.id as string;

    const invite = await requestJson(srv.baseUrl, 'POST', `/api/flats/${flatId}/invite`, {
      cookies: tenantReg.cookies,
    });
    await requestJson(srv.baseUrl, 'POST', `/api/invites/${invite.body.data.invite.token}/accept`, {
      cookies: landlordReg.cookies,
    });

    const itemA = await requestJson(srv.baseUrl, 'POST', `/api/flats/${flatId}/entries`, {
      cookies: tenantReg.cookies,
      body: {
        type: 'ITEM_RECORDED',
        phase: 'MOVE_IN',
        room: 'Living Room',
        label: 'Wall paint',
        condition: 4,
        notes: 'Freshly painted',
        photos: [],
      },
    });
    const itemB = await requestJson(srv.baseUrl, 'POST', `/api/flats/${flatId}/entries`, {
      cookies: tenantReg.cookies,
      body: {
        type: 'ITEM_RECORDED',
        phase: 'MOVE_IN',
        room: 'Kitchen',
        label: 'Sink faucet',
        condition: 3,
        notes: 'Minor mineral stain',
        photos: [],
      },
    });

    const itemAId = itemA.body.data.entry.itemId as string;
    const itemBId = itemB.body.data.entry.itemId as string;

    await requestJson(srv.baseUrl, 'POST', `/api/flats/${flatId}/entries`, {
      cookies: landlordReg.cookies,
      body: {
        type: 'ATTESTATION',
        phase: 'MOVE_IN',
        targetSeq: itemA.body.data.entry.seq,
        decision: 'ATTESTED',
      },
    });
    await requestJson(srv.baseUrl, 'POST', `/api/flats/${flatId}/entries`, {
      cookies: landlordReg.cookies,
      body: {
        type: 'ATTESTATION',
        phase: 'MOVE_IN',
        targetSeq: itemB.body.data.entry.seq,
        decision: 'ATTESTED',
      },
    });

    await requestJson(srv.baseUrl, 'POST', `/api/flats/${flatId}/phases/move-in/approve-lock`, {
      cookies: tenantReg.cookies,
    });
    await requestJson(srv.baseUrl, 'POST', `/api/flats/${flatId}/phases/move-in/approve-lock`, {
      cookies: landlordReg.cookies,
    });
    await requestJson(srv.baseUrl, 'POST', `/api/flats/${flatId}/phases/move-out/start`, {
      cookies: landlordReg.cookies,
    });

    const earlyReport = await requestJson(srv.baseUrl, 'POST', `/api/flats/${flatId}/report`, {
      cookies: landlordReg.cookies,
    });
    assert.equal(earlyReport.status, 409);

    const moWall = await requestJson(srv.baseUrl, 'POST', `/api/flats/${flatId}/entries`, {
      cookies: landlordReg.cookies,
      body: {
        type: 'ITEM_RECORDED',
        phase: 'MOVE_OUT',
        itemId: itemAId,
        room: 'Living Room',
        label: 'Wall paint',
        condition: 2,
        notes: 'Scuff marks near couch',
        photos: [],
      },
    });
    const moSink = await requestJson(srv.baseUrl, 'POST', `/api/flats/${flatId}/entries`, {
      cookies: tenantReg.cookies,
      body: {
        type: 'ITEM_RECORDED',
        phase: 'MOVE_OUT',
        itemId: itemBId,
        room: 'Kitchen',
        label: 'Sink faucet',
        condition: 3,
        notes: 'Same as move-in',
        photos: [],
      },
    });

    await requestJson(srv.baseUrl, 'POST', `/api/flats/${flatId}/entries`, {
      cookies: tenantReg.cookies,
      body: {
        type: 'ATTESTATION',
        phase: 'MOVE_OUT',
        targetSeq: moWall.body.data.entry.seq,
        decision: 'DISPUTED',
        comment: 'Regular wear and tear',
      },
    });
    await requestJson(srv.baseUrl, 'POST', `/api/flats/${flatId}/entries`, {
      cookies: landlordReg.cookies,
      body: {
        type: 'ATTESTATION',
        phase: 'MOVE_OUT',
        targetSeq: moSink.body.data.entry.seq,
        decision: 'ATTESTED',
      },
    });

    await requestJson(srv.baseUrl, 'POST', `/api/flats/${flatId}/phases/move-out/approve-lock`, {
      cookies: tenantReg.cookies,
    });
    await requestJson(srv.baseUrl, 'POST', `/api/flats/${flatId}/phases/move-out/approve-lock`, {
      cookies: landlordReg.cookies,
    });

    const diffRes = await requestJson(srv.baseUrl, 'GET', `/api/flats/${flatId}/diff`, {
      cookies: tenantReg.cookies,
    });
    assert.equal(diffRes.status, 200);
    assert.equal(diffRes.body.data.summary.total, 2);
    assert.equal(diffRes.body.data.summary.degraded, 1);
    assert.equal(diffRes.body.data.summary.unchanged, 1);
    assert.equal(diffRes.body.data.summary.disputedCount, 1);
    assert.equal(diffRes.body.data.analytics.outcomeTier, 'DISPUTED_REVIEW_REQUIRED');
    assert.equal(diffRes.body.data.analytics.moveInScorePct, 70);
    assert.equal(diffRes.body.data.analytics.moveOutScorePct, 50);
    assert.equal(diffRes.body.data.analytics.consensusScorePct, 50);
    assert.ok(diffRes.body.data.analytics.estimatedHoldbackPaise > 0);
    assert.ok(diffRes.body.data.analytics.conclusionSummary.includes('Move-out condition stands at 50%'));

    const genRes = await requestJson(srv.baseUrl, 'POST', `/api/flats/${flatId}/report`, {
      cookies: tenantReg.cookies,
    });
    assert.equal(genRes.status, 201);
    const shareToken = genRes.body.data.report.shareToken as string;
    assert.ok(shareToken.length >= 32);

    const flatAfter = await requestJson(srv.baseUrl, 'GET', `/api/flats/${flatId}`, {
      cookies: tenantReg.cookies,
    });
    assert.equal(flatAfter.body.data.flat.status, 'CLOSED');

    const pdfRes = await fetch(`${srv.baseUrl}/api/flats/${flatId}/report/pdf`, {
      headers: { Cookie: tenantReg.cookies.join('; ') },
    });
    assert.equal(pdfRes.status, 200);
    assert.equal(pdfRes.headers.get('content-type'), 'application/pdf');
    const pdfBuf = Buffer.from(await pdfRes.arrayBuffer());
    assert.equal(pdfBuf.subarray(0, 5).toString('utf8'), '%PDF-');

    const receiptRes = await requestJson(srv.baseUrl, 'GET', `/api/flats/${flatId}/receipt`, {
      cookies: tenantReg.cookies,
    });
    assert.equal(receiptRes.status, 200);
    const receipt = receiptRes.body.data.receipt;
    assert.equal(
      verifyReceiptSignature(
        {
          flatId: receipt.flatId,
          headSeq: receipt.headSeq,
          headHash: receipt.headHash,
          generatedAt: receipt.generatedAt,
        },
        receipt.signature,
        srv.config.receiptSecret,
      ),
      true,
    );
    assert.equal(
      verifyReceiptSignature(
        {
          flatId: receipt.flatId,
          headSeq: receipt.headSeq,
          headHash: '0'.repeat(64),
          generatedAt: receipt.generatedAt,
        },
        receipt.signature,
        srv.config.receiptSecret,
      ),
      false,
    );

    const verifyPublicRes = await requestJson(
      srv.baseUrl,
      'GET',
      `/api/public/verify/${shareToken}`,
    );
    assert.equal(verifyPublicRes.status, 200);
    assert.equal(verifyPublicRes.body.data.verification.valid, true);
    assert.equal(verifyPublicRes.body.data.receiptValid, true);
    const serialized = JSON.stringify(verifyPublicRes.body);
    assert.equal(serialized.includes(tenantEmail), false);
    assert.equal(serialized.includes(landlordEmail), false);
    assert.equal(serialized.includes(tenantName), false);
    assert.equal(serialized.includes(landlordName), false);

    const listSamples = await requestJson(srv.baseUrl, 'GET', '/api/public/sample-reports');
    assert.equal(listSamples.status, 200);
    assert.equal(listSamples.body.data.scenarios.length, 5);

    const sampleDetail = await requestJson(
      srv.baseUrl,
      'GET',
      '/api/public/sample-reports/demo-12b',
    );
    assert.equal(sampleDetail.status, 200);
    assert.equal(sampleDetail.body.data.verification.valid, true);
    assert.equal(sampleDetail.body.data.scenarios.length, 5);

    const scenarioPdfRes = await fetch(`${srv.baseUrl}/api/public/sample-reports/demo-12b/pdf`);
    assert.equal(scenarioPdfRes.status, 200);
    assert.equal(scenarioPdfRes.headers.get('content-type'), 'application/pdf');
    const scenarioPdfBuf = Buffer.from(await scenarioPdfRes.arrayBuffer());
    assert.equal(scenarioPdfBuf.subarray(0, 5).toString('utf8'), '%PDF-');

    const fullRefundVerify = await requestJson(
      srv.baseUrl,
      'GET',
      '/api/public/sample-reports/scenario-full-refund',
    );
    assert.equal(fullRefundVerify.status, 200);
    assert.equal(fullRefundVerify.body.data.analytics.outcomeTier, 'FULL_REFUND_SUPPORTED');
    assert.equal(fullRefundVerify.body.data.analytics.estimatedHoldbackPaise, 0);

    const tamperedScenario = await requestJson(
      srv.baseUrl,
      'GET',
      '/api/public/sample-reports/scenario-tampered',
    );
    assert.equal(tamperedScenario.status, 200);
    assert.equal(tamperedScenario.body.data.verification.valid, false);
    assert.equal(tamperedScenario.body.data.verification.firstBrokenSeq, 3);

    const deductionReceipt = await requestJson(
      srv.baseUrl,
      'GET',
      '/api/public/sample-reports/scenario-deduction/receipt',
    );
    assert.equal(deductionReceipt.status, 200);
    assert.equal(deductionReceipt.body.data.receipt.integrityValid, true);

    const verifyRejectsSampleToken = await requestJson(
      srv.baseUrl,
      'GET',
      '/api/public/verify/demo-12b',
    );
    assert.equal(verifyRejectsSampleToken.status, 404);

    // T-2: Tampering 1 field in MongoDB ledger entry breaks public verify & blocks new report generation
    await srv.db.ledgerEntries.updateOne(
      { flatId, seq: 3 },
      {
        $set: {
          payload: {
            room: 'Living Room',
            label: 'Wall paint',
            condition: 1,
            notes: 'Tampered',
            photos: [],
          },
        },
      },
    );

    const brokenReportAttempt = await requestJson(srv.baseUrl, 'POST', `/api/flats/${flatId}/report`, {
      cookies: landlordReg.cookies,
    });
    assert.equal(brokenReportAttempt.status, 422);

    const brokenVerify = await requestJson(
      srv.baseUrl,
      'GET',
      `/api/public/verify/${shareToken}`,
    );
    assert.equal(brokenVerify.status, 200);
    assert.equal(brokenVerify.body.data.verification.valid, false);
    assert.equal(brokenVerify.body.data.verification.firstBrokenSeq, 3);
  } finally {
    await srv.close();
  }
});
