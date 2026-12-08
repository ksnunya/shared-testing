const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

export function validateUpload(kind, contentType, data) {
  const icon = kind === 'icon';
  const limit = icon ? 1_500_000 : 10_000_000;
  if (!Buffer.isBuffer(data) || !data.length || data.length > limit) {
    throw new RangeError('File exceeds the permitted size or is empty');
  }
  const signatures = {
    'image/png': () => data.subarray(0, 8).equals(PNG),
    'image/jpeg': () => data[0] === 0xff && data[1] === 0xd8 && data[2] === 0xff,
    'image/webp': () => data.toString('ascii', 0, 4) === 'RIFF' && data.toString('ascii', 8, 12) === 'WEBP',
    'video/mp4': () => !icon && data.toString('ascii', 4, 8) === 'ftyp',
  };
  if (!Object.hasOwn(signatures, contentType) || !signatures[contentType]()) {
    throw new RangeError('File content does not match an allowed media type');
  }
}
