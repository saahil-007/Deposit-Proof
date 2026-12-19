import 'dotenv/config';
import fs from 'node:fs/promises';
import path from 'node:path';
import { connectMongoDatabase } from '../config/db.ts';
import { loadConfig } from '../config/env.ts';
import { registerUser } from '../services/auth.service.ts';
import { acceptFlatInvite, createFlat, createFlatInvite } from '../services/flat.service.ts';
import {
  appendInspectionEntry,
  approvePhaseLock,
  startMoveOutPhase,
} from '../services/inspection.service.ts';
import { generateFlatReport } from '../services/report.service.ts';
import { savePhotoUpload } from '../services/upload.service.ts';
import { LocalDiskStorage } from '../storage/localDisk.ts';
import { MongoBlobStorage } from '../storage/mongoStorage.ts';

const FALLBACK_PNG = Buffer.from(
  '89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000a49444154789c63000100000500010d0a2db40000000049454e44ae426082',
  'hex',
);

async function loadDemoPhoto(filename: string): Promise<{ buffer: Buffer; mime: string }> {
  const fullPath = path.resolve(
    process.cwd(),
    'frontend',
    'src',
    'assets',
    'images',
    filename,
  );
  try {
    const buffer = await fs.readFile(fullPath);
    return { buffer, mime: 'image/jpeg' };
  } catch {
    return { buffer: FALLBACK_PNG, mime: 'image/png' };
  }
}

async function main() {
  const config = loadConfig();
  if (!config.mongoUri) {
    console.error('MONGODB_URI is required to run seed. Set MONGODB_URI in your environment first.');
    process.exit(1);
  }

  const db = await connectMongoDatabase(config);
  const storage =
    config.uploadStorage === 'disk'
      ? new LocalDiskStorage(config.uploadDir)
      : new MongoBlobStorage(db);

  try {
    const existingFlat = await db.flats.findOne({ title: 'Flat 12B, Sea View Residency' });
    if (existingFlat) {
      console.log(
        `Seed already present: ${existingFlat.title} (${existingFlat._id}, ${existingFlat.status})`,
      );
      console.log('Demo Tenant:   aarav@depositproof.demo / DemoPass123!');
      console.log('Demo Landlord: priya@depositproof.demo / DemoPass123!');
      return;
    }

    let tenantUser = await db.users.findOne({ email: 'aarav@depositproof.demo' });
    if (!tenantUser) {
      const reg = await registerUser(db, config, {
        name: 'Aarav Mehta',
        email: 'aarav@depositproof.demo',
        password: 'DemoPass123!',
      });
      tenantUser = await db.users.findOne({ _id: reg.user.id });
    }

    let landlordUser = await db.users.findOne({ email: 'priya@depositproof.demo' });
    if (!landlordUser) {
      const reg = await registerUser(db, config, {
        name: 'Priya Nair',
        email: 'priya@depositproof.demo',
        password: 'DemoPass123!',
      });
      landlordUser = await db.users.findOne({ _id: reg.user.id });
    }

    if (!tenantUser || !landlordUser) {
      throw new Error('Failed to create or load demo users.');
    }

    const flat = await createFlat(db, tenantUser._id, {
      title: 'Flat 12B, Sea View Residency',
      address: '14th Road, Andheri West, Mumbai 400053',
      tenancyStartDate: '2025-07-01',
      depositAmountPaise: 15000000,
      creatorRole: 'tenant',
    });

    const invite = await createFlatInvite(db, config, flat.id, tenantUser._id);
    await acceptFlatInvite(db, invite.token, landlordUser._id);

    const livingPhotoBytes = await loadDemoPhoto('flat_living_room_sofa_1797499693654.jpg');
    const kitchenPhotoBytes = await loadDemoPhoto('flat_kitchen_counter_1797499689409.jpg');

    const livingUpload = await savePhotoUpload(db, storage, {
      flatId: flat.id,
      uploaderId: tenantUser._id,
      buffer: livingPhotoBytes.buffer,
      declaredMime: livingPhotoBytes.mime,
    });
    const kitchenUpload = await savePhotoUpload(db, storage, {
      flatId: flat.id,
      uploaderId: tenantUser._id,
      buffer: kitchenPhotoBytes.buffer,
      declaredMime: kitchenPhotoBytes.mime,
    });

    const moveInWall = await appendInspectionEntry(db, flat.id, tenantUser._id, 'tenant', {
      type: 'ITEM_RECORDED',
      phase: 'MOVE_IN',
      itemId: 'item_wall_paint',
      room: 'Living Room',
      label: 'Wall paint',
      condition: 4,
      notes: 'Clean eggshell paint; faint scuff near balcony door.',
      photos: [
        {
          uploadId: livingUpload.uploadId,
          sha256: livingUpload.sha256,
          mime: livingUpload.mime as 'image/jpeg' | 'image/png' | 'image/webp',
          bytes: livingUpload.bytes,
        },
      ],
    });

    const moveInKitchen = await appendInspectionEntry(db, flat.id, tenantUser._id, 'tenant', {
      type: 'ITEM_RECORDED',
      phase: 'MOVE_IN',
      itemId: 'item_granite_counter',
      room: 'Kitchen',
      label: 'Granite countertop',
      condition: 4,
      notes: 'No cracks; sink sealant intact.',
      photos: [
        {
          uploadId: kitchenUpload.uploadId,
          sha256: kitchenUpload.sha256,
          mime: kitchenUpload.mime as 'image/jpeg' | 'image/png' | 'image/webp',
          bytes: kitchenUpload.bytes,
        },
      ],
    });

    const moveInFan = await appendInspectionEntry(db, flat.id, tenantUser._id, 'tenant', {
      type: 'ITEM_RECORDED',
      phase: 'MOVE_IN',
      itemId: 'item_ceiling_fan',
      room: 'Living Room',
      label: 'Ceiling fan',
      condition: 3,
      notes: 'Runs smoothly across speeds 1 to 5.',
      photos: [],
    });

    for (const seq of [moveInWall.entry.seq, moveInKitchen.entry.seq, moveInFan.entry.seq]) {
      await appendInspectionEntry(db, flat.id, landlordUser._id, 'landlord', {
        type: 'ATTESTATION',
        phase: 'MOVE_IN',
        targetSeq: seq,
        decision: 'ATTESTED',
      });
    }

    await approvePhaseLock(db, flat.id, tenantUser._id, 'tenant', 'MOVE_IN');
    await approvePhaseLock(db, flat.id, landlordUser._id, 'landlord', 'MOVE_IN');
    await startMoveOutPhase(db, flat.id, landlordUser._id);

    const moveOutWall = await appendInspectionEntry(db, flat.id, landlordUser._id, 'landlord', {
      type: 'ITEM_RECORDED',
      phase: 'MOVE_OUT',
      itemId: 'item_wall_paint',
      room: 'Living Room',
      label: 'Wall paint',
      condition: 2,
      notes: 'Noticeable dark marks behind sofa wall.',
      photos: [],
    });

    const moveOutKitchen = await appendInspectionEntry(db, flat.id, tenantUser._id, 'tenant', {
      type: 'ITEM_RECORDED',
      phase: 'MOVE_OUT',
      itemId: 'item_granite_counter',
      room: 'Kitchen',
      label: 'Granite countertop',
      condition: 5,
      notes: 'Deep cleaned and silicone joints re-sealed prior to key handover.',
      photos: [],
    });

    const moveOutFan = await appendInspectionEntry(db, flat.id, tenantUser._id, 'tenant', {
      type: 'ITEM_RECORDED',
      phase: 'MOVE_OUT',
      itemId: 'item_ceiling_fan',
      room: 'Living Room',
      label: 'Ceiling fan',
      condition: 3,
      notes: 'Same working condition as move-in.',
      photos: [],
    });

    await appendInspectionEntry(db, flat.id, tenantUser._id, 'tenant', {
      type: 'ATTESTATION',
      phase: 'MOVE_OUT',
      targetSeq: moveOutWall.entry.seq,
      decision: 'DISPUTED',
      comment: 'Normal wear after 11 months; corner scuff existed on move-in photo.',
    });
    await appendInspectionEntry(db, flat.id, landlordUser._id, 'landlord', {
      type: 'ATTESTATION',
      phase: 'MOVE_OUT',
      targetSeq: moveOutKitchen.entry.seq,
      decision: 'ATTESTED',
    });
    await appendInspectionEntry(db, flat.id, landlordUser._id, 'landlord', {
      type: 'ATTESTATION',
      phase: 'MOVE_OUT',
      targetSeq: moveOutFan.entry.seq,
      decision: 'ATTESTED',
    });

    await approvePhaseLock(db, flat.id, tenantUser._id, 'tenant', 'MOVE_OUT');
    await approvePhaseLock(db, flat.id, landlordUser._id, 'landlord', 'MOVE_OUT');

    const report = await generateFlatReport(db, storage, config, flat.id, landlordUser._id);

    console.log('Seeded Deposit Proof demo flat in MongoDB successfully.');
    console.log(`Flat ID:       ${flat.id}`);
    console.log(`Demo Tenant:   aarav@depositproof.demo / DemoPass123!`);
    console.log(`Demo Landlord: priya@depositproof.demo / DemoPass123!`);
    console.log(`Verify URL:    ${report.verifyUrl}`);
  } finally {
    await db.close();
  }
}

main().catch((err) => {
  console.error('Seed failed:', err);
  process.exit(1);
});
