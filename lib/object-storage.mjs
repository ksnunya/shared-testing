let storage;

async function settings() {
  const bucket = process.env.EVIDENCE_BUCKET;
  if (!bucket || !process.env.EVIDENCE_REGION) {
    throw Object.assign(new Error('Private object storage is not configured'), { status: 503 });
  }
  storage ??= Promise.all([import('@aws-sdk/client-s3'), import('@aws-sdk/s3-request-presigner')])
    .then(([sdk, signer]) => ({
      sdk, signer, bucket,
      client: new sdk.S3Client({
        region: process.env.EVIDENCE_REGION,
        endpoint: process.env.EVIDENCE_ENDPOINT || undefined,
        forcePathStyle: Boolean(process.env.EVIDENCE_ENDPOINT),
      }),
    }));
  return storage;
}

export async function storeObject(key, data, contentType) {
  const { sdk, client, bucket } = await settings();
  await client.send(new sdk.PutObjectCommand({ Bucket: bucket, Key: key, Body: data, ContentType: contentType }));
}

export async function deleteObject(key) {
  const { sdk, client, bucket } = await settings();
  await client.send(new sdk.DeleteObjectCommand({ Bucket: bucket, Key: key }));
}

export async function signedObjectUrl(key) {
  const { sdk, signer, client, bucket } = await settings();
  return signer.getSignedUrl(client, new sdk.GetObjectCommand({
    Bucket: bucket, Key: key, ResponseContentDisposition: 'attachment',
  }), { expiresIn: 60 });
}
