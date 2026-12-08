import assert from 'node:assert/strict';
import test from 'node:test';
import { validateUpload } from '../lib/upload-policy.mjs';

test('uploaded icons must match an allowed raster format and size', () => {
  const png = Buffer.from('89504e470d0a1a0a', 'hex');
  assert.doesNotThrow(() => validateUpload('icon', 'image/png', png));
  assert.throws(() => validateUpload('icon', 'image/jpeg', png), /media type/);
  assert.throws(() => validateUpload('icon', 'image/png', Buffer.alloc(1_500_001)), /size/);
  assert.throws(() => validateUpload('icon', 'image/svg+xml', Buffer.from('<svg/>')), /media type/);
});

test('MP4 evidence is accepted for surveys only', () => {
  const mp4 = Buffer.from('00000018667479706d703432', 'hex');
  assert.doesNotThrow(() => validateUpload('survey', 'video/mp4', mp4));
  assert.throws(() => validateUpload('icon', 'video/mp4', mp4), /media type/);
});
