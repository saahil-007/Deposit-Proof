import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { createApp } from '../app.ts';
import { openDatabase } from '../config/db.ts';
import { loadConfig } from '../config/env.ts';

// Minimal valid 1x1 PNG buffer
const VALID_PNG = Buffer.from(
  '89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000a49444154789c63000100000500010d0a2db40000000049454e44ae426082',
  'hex',
);

async function requestJson(
  baseUrl: string,
  method: string,
  urlPath: string,
  options: { body?: unknown; cookies?: string[]; headers?: Record<string, string> } = {},
) {
  const res = await fetch(`${baseUrl}${urlPath}`, {
    method,
    headers: {
      ...(options.body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      ...(options.cookies?.length ? { Cookie: options.cookies.join('; ') } : {}),
      ...(options.headers || {}),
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

async function uploadFile(
  baseUrl: string,
  flatId: string,
  cookies: string[],
  fileBytes: Buffer,
  filename: string,
  mime: string,
) {
  const form = new FormData();
  form.append('photo', new Blob([new Uint8Array(fileBytes)], { type: mime }), filename);
  const res = await fetch(`${baseUrl}/api/flats/${flatId}/photos`, {
    method: 'POST',
    headers: { Cookie: cookies.join('; ') },
    body: form,
  });
  const text = await res.text();
  return {
    status: res.status,
    body: text ? (JSON.parse(text) as Record<string, any>) : {},
  };
}

async function createModule2Server() {
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'dp-m2-'));
  const uploadDir = path.join(tmpDir, 'uploads');
  const db = openDatabase(':memory:');
  const config = loadConfig({
    dbPath: ':memory:',
    uploadDir,
    disableRateLimit: true,
    jwtSecret: 'test-jwt-secret-000000000000000000000000',
    receiptSecret: 'test-receipt-secret-000000000000000000',
  });
  const app = createApp({ db, config });
  const server = http.createServer(app);
  return new Promise<{
    baseUrl: string;
    uploadDir: string;
    db: ReturnType<typeof openDatabase>;
    close: () => Promise<void>;
  }>((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address() as { port: number };
      resolve({
        baseUrl: `http://127.0.0.1:${addr.port}`,
        uploadDir,
        db,
        close: () =>
          new Promise((resClose) => {
            server.close(async () => {
              db.close();
              await fs.rm(tmpDir, { recursive: true, force: true });
              resClose();
            });
          }),
      });
    });
  });
}

test('Module 2 integration: photos (T-5/T-12/T-13), entries, attestation (T-6), concurrency (T-10/T-11), phase lock (T-8/T-9)', async () => {
  const srv = await createModule2Server();
  try {
    const tReg = await requestJson(srv.baseUrl, 'POST', '/api/auth/register', {
      body: { name: 'Tenant One', email: 'tenant@example.com', password: 'password123' },
    });
    const lReg = await requestJson(srv.baseUrl, 'POST', '/api/auth/register', {
      body: { name: 'Landlord One', email: 'landlord@example.com', password: 'password123' },
    });
    const tCookies = tReg.cookies;
    const lCookies = lReg.cookies;

    const flatRes = await requestJson(srv.baseUrl, 'POST', '/api/flats', {
      cookies: tCookies,
      body: {
        title: 'Flat 4A',
        address: 'Indiranagar 100ft Road, Bengaluru',
        tenancyStartDate: '2026-02-01',
        depositAmountPaise: 12000000,
        creatorRole: 'tenant',
      },
    });
    const flatId = flatRes.body.data.flat.id as string;

    const invRes = await requestJson(srv.baseUrl, 'POST', `/api/flats/${flatId}/invite`, {
      cookies: tCookies,
    });
    await requestJson(
      srv.baseUrl,
      'POST',
      `/api/invites/${invRes.body.data.invite.token}/accept`,
      { cookies: lCookies },
    );

    // T-12: Spoofed extension / non-image bytes rejected with 415
    const badMime = await uploadFile(
      srv.baseUrl,
      flatId,
      tCookies,
      Buffer.from('not really an image'),
      'fake.jpg',
      'image/jpeg',
    );
    assert.equal(badMime.status, 415);

    // T-13: Oversized (> 5MB) rejected with 413
    const huge = Buffer.alloc(5 * 1024 * 1024 + 64, 0);
    const tooBig = await uploadFile(srv.baseUrl, flatId, tCookies, huge, 'big.png', 'image/png');
    assert.equal(tooBig.status, 413);

    // Valid PNG upload + authenticated download
    const up = await uploadFile(srv.baseUrl, flatId, tCookies, VALID_PNG, 'wall.png', 'image/png');
    assert.equal(up.status, 201);
    const photoRef = up.body.data;

    const unauthPhoto = await fetch(`${srv.baseUrl}/api/flats/${flatId}/photos/${photoRef.uploadId}`);
    assert.equal(unauthPhoto.status, 401);

    // T-11: Idempotent append
    const idemKey = 'idem-wall-1';
    const itemCreate1 = await requestJson(srv.baseUrl, 'POST', `/api/flats/${flatId}/entries`, {
      cookies: tCookies,
      headers: { 'Idempotency-Key': idemKey },
      body: {
        type: 'ITEM_RECORDED',
        phase: 'MOVE_IN',
        room: 'Living Room',
        label: 'Wall paint',
        condition: 4,
        notes: 'Fresh coat',
        photos: [photoRef],
      },
    });
    assert.equal(itemCreate1.status, 201);
    const wallSeq = itemCreate1.body.data.entry.seq as number;
    const wallItemId = itemCreate1.body.data.entry.itemId as string;

    const itemCreateReplay = await requestJson(srv.baseUrl, 'POST', `/api/flats/${flatId}/entries`, {
      cookies: tCookies,
      headers: { 'Idempotency-Key': idemKey },
      body: {
        type: 'ITEM_RECORDED',
        phase: 'MOVE_IN',
        room: 'Living Room',
        label: 'Wall paint',
        condition: 4,
        notes: 'Fresh coat',
        photos: [photoRef],
      },
    });
    assert.equal(itemCreateReplay.status, 200);
    assert.equal(itemCreateReplay.body.data.entry.seq, wallSeq);

    // T-6: Author cannot attest own entry -> 403
    const selfAttest = await requestJson(srv.baseUrl, 'POST', `/api/flats/${flatId}/entries`, {
      cookies: tCookies,
      body: {
        type: 'ATTESTATION',
        phase: 'MOVE_IN',
        targetSeq: wallSeq,
        decision: 'ATTESTED',
      },
    });
    assert.equal(selfAttest.status, 403);

    // T-9: Approve lock with pending item -> 422 with pendingItems
    const lockWithPending = await requestJson(
      srv.baseUrl,
      'POST',
      `/api/flats/${flatId}/phases/move-in/approve-lock`,
      { cookies: tCookies },
    );
    assert.equal(lockWithPending.status, 422);
    assert.equal(lockWithPending.body.error.details.pendingItems.length, 1);

    // T-10: 10 parallel appends succeed cleanly with contiguous seq
    const parallelPromises = Array.from({ length: 10 }, (_, idx) =>
      requestJson(srv.baseUrl, 'POST', `/api/flats/${flatId}/entries`, {
        cookies: idx % 2 === 0 ? tCookies : lCookies,
        body: {
          type: 'ITEM_RECORDED',
          phase: 'MOVE_IN',
          room: 'Bedroom',
          label: `Fixture ${idx + 1}`,
          condition: 4,
          notes: 'Checked',
          photos: [],
        },
      }),
    );
    const parallelResults = await Promise.all(parallelPromises);
    for (const r of parallelResults) {
      assert.equal(r.status, 201);
    }
    const seqs = parallelResults.map((r) => r.body.data.entry.seq as number).sort((a, b) => a - b);
    assert.deepEqual(seqs, [4, 5, 6, 7, 8, 9, 10, 11, 12, 13]);

    // Attest all 11 items from the opposite party
    const itemsRes = await requestJson(
      srv.baseUrl,
      'GET',
      `/api/flats/${flatId}/items?phase=move-in`,
      { cookies: tCookies },
    );
    assert.equal(itemsRes.body.data.total, 11);

    for (const item of itemsRes.body.data.items) {
      const reviewerCookies = item.authorRole === 'tenant' ? lCookies : tCookies;
      const attRes = await requestJson(srv.baseUrl, 'POST', `/api/flats/${flatId}/entries`, {
        cookies: reviewerCookies,
        body: {
          type: 'ATTESTATION',
          phase: 'MOVE_IN',
          targetSeq: item.seq,
          decision: 'ATTESTED',
        },
      });
      assert.equal(attRes.status, 201);
    }

    // Both parties approve move-in lock
    const approveT = await requestJson(
      srv.baseUrl,
      'POST',
      `/api/flats/${flatId}/phases/move-in/approve-lock`,
      { cookies: tCookies },
    );
    assert.equal(approveT.status, 200);
    assert.equal(approveT.body.data.lockedNow, false);

    // Idempotent duplicate approval
    const approveTAgain = await requestJson(
      srv.baseUrl,
      'POST',
      `/api/flats/${flatId}/phases/move-in/approve-lock`,
      { cookies: tCookies },
    );
    assert.equal(approveTAgain.status, 200);
    assert.equal(approveTAgain.body.data.alreadyApproved, true);

    const approveL = await requestJson(
      srv.baseUrl,
      'POST',
      `/api/flats/${flatId}/phases/move-in/approve-lock`,
      { cookies: lCookies },
    );
    assert.equal(approveL.status, 200);
    assert.equal(approveL.body.data.lockedNow, true);
    assert.equal(approveL.body.data.flat.status, 'MOVE_IN_LOCKED');

    // T-8: Recording while locked returns 409
    const writeAfterLock = await requestJson(srv.baseUrl, 'POST', `/api/flats/${flatId}/entries`, {
      cookies: tCookies,
      body: {
        type: 'ITEM_RECORDED',
        phase: 'MOVE_IN',
        room: 'Balcony',
        label: 'Grille',
        condition: 4,
        notes: '',
        photos: [],
      },
    });
    assert.equal(writeAfterLock.status, 409);

    // Verify valid before photo tamper
    const verifyOk = await requestJson(srv.baseUrl, 'GET', `/api/flats/${flatId}/verify`, {
      cookies: tCookies,
    });
    assert.equal(verifyOk.status, 200);
    assert.equal(verifyOk.body.data.verification.valid, true);
    assert.equal(verifyOk.body.data.verification.checkedPhotos, 1);

    // Start move-out and ensure brand-new itemId is blocked (FR-10)
    const startMoveOut = await requestJson(
      srv.baseUrl,
      'POST',
      `/api/flats/${flatId}/phases/move-out/start`,
      { cookies: lCookies },
    );
    assert.equal(startMoveOut.status, 200);
    assert.equal(startMoveOut.body.data.flat.status, 'MOVE_OUT_OPEN');

    const newItemAtMoveOut = await requestJson(
      srv.baseUrl,
      'POST',
      `/api/flats/${flatId}/entries`,
      {
        cookies: lCookies,
        body: {
          type: 'ITEM_RECORDED',
          phase: 'MOVE_OUT',
          room: 'Kitchen',
          label: 'New item',
          condition: 3,
          notes: '',
          photos: [],
        },
      },
    );
    assert.equal(newItemAtMoveOut.status, 422);

    const reassessWall = await requestJson(srv.baseUrl, 'POST', `/api/flats/${flatId}/entries`, {
      cookies: lCookies,
      body: {
        type: 'ITEM_RECORDED',
        phase: 'MOVE_OUT',
        itemId: wallItemId,
        room: 'Living Room',
        label: 'Wall paint',
        condition: 2,
        notes: 'Scuff marks near door',
        photos: [],
      },
    });
    assert.equal(reassessWall.status, 201);

    // T-5: Replace photo file on disk -> verify fails at exact seq
    const uploadRow = srv.db
      .prepare('SELECT storage_key FROM uploads WHERE id = ?')
      .get(photoRef.uploadId) as { storage_key: string };
    await fs.writeFile(path.join(srv.uploadDir, uploadRow.storage_key), Buffer.from('tampered-bytes'));

    const verifyTampered = await requestJson(srv.baseUrl, 'GET', `/api/flats/${flatId}/verify`, {
      cookies: tCookies,
    });
    assert.equal(verifyTampered.status, 200);
    assert.equal(verifyTampered.body.data.verification.valid, false);
    assert.equal(verifyTampered.body.data.verification.firstBrokenSeq, wallSeq);
  } finally {
    await srv.close();
  }
});
