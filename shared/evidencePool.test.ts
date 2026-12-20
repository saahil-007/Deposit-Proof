import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileTypeFromBuffer } from 'file-type';
import {
  EVIDENCE_FIXTURES,
  EVIDENCE_POOL,
  MOVE_IN_POOL,
  getAfterImagesForFixture,
  matchFixtureKey,
} from './evidencePool.ts';
import { EVIDENCE_POOL_FILE_META } from './evidencePoolMeta.ts';

test('evidence pool contains >= 30 real valid JPEG images and 5-10 after variants per fixture', async () => {
  assert.ok(EVIDENCE_POOL.length >= 30, `Expected >= 30 total images, got ${EVIDENCE_POOL.length}`);
  assert.ok(MOVE_IN_POOL.length >= 30, `Expected >= 30 move-in images, got ${MOVE_IN_POOL.length}`);

  const uniquePaths = new Set(EVIDENCE_POOL.map((img) => img.imageUrl));
  assert.ok(uniquePaths.size >= 30, `Expected >= 30 unique image files, got ${uniquePaths.size}`);

  for (const fixture of EVIDENCE_FIXTURES) {
    const afterList = getAfterImagesForFixture(fixture.key);
    assert.ok(
      afterList.length >= 5 && afterList.length <= 10,
      `Fixture ${fixture.key} expected 5-10 after images, got ${afterList.length}`,
    );
  }

  for (const img of EVIDENCE_POOL) {
    const rel = img.imageUrl.replace(/^\/+/, '');
    const absPath = path.resolve(process.cwd(), 'public', rel);
    const buf = await fs.readFile(absPath);
    assert.ok(buf.byteLength > 5_000 && buf.byteLength <= 5 * 1024 * 1024);
    const detected = await fileTypeFromBuffer(buf);
    assert.equal(detected?.mime, 'image/jpeg', `${img.imageUrl} must be a genuine JPEG`);

    const digest = EVIDENCE_POOL_FILE_META[img.imageUrl];
    assert.ok(digest, `Missing digest metadata for ${img.imageUrl}`);
    assert.equal(digest.bytes, buf.byteLength, `Byte count mismatch for ${img.imageUrl}`);
    assert.equal(
      digest.sha256,
      crypto.createHash('sha256').update(buf).digest('hex'),
      `SHA-256 mismatch for ${img.imageUrl}`,
    );
  }
});

test('matchFixtureKey resolves fixture families cleanly', () => {
  assert.equal(matchFixtureKey('Living Room', 'Wall paint'), 'wall-paint');
  assert.equal(matchFixtureKey('Kitchen', 'Granite countertop'), 'kitchen-counter');
  assert.equal(matchFixtureKey('Bathroom', '15L wall geyser'), 'bathroom-geyser');
  assert.equal(matchFixtureKey('Bedroom', 'Wardrobe'), 'wardrobe-floor');
  assert.equal(matchFixtureKey('Balcony', 'Safety grille'), 'balcony-grille');
  assert.equal(matchFixtureKey('Entry', 'Ceiling fan & main door'), 'fan-door');
});
