const { randomUUID } = require('node:crypto');
const { S3Client, PutObjectCommand } = require('@aws-sdk/client-s3');
const { getSignedUrl } = require('@aws-sdk/s3-request-presigner');

const s3 = new S3Client({ requestChecksumCalculation: 'WHEN_REQUIRED' });

function reply(statusCode, body) {
  return {
    statusCode,
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  };
}

exports.handler = async (event) => {
  if (event.headers['x-api-key'] !== process.env.API_KEY) {
    return reply(401, { error: 'invalid api key' });
  }

  const objectKey = `camera/${randomUUID()}.bmp`;
  const uploadUrl = await getSignedUrl(
    s3,
    new PutObjectCommand({ Bucket: process.env.BUCKET, Key: objectKey, ContentType: 'image/bmp' }),
    { expiresIn: 300, signableHeaders: new Set(['content-type']) },
  );

  return reply(200, { upload_url: uploadUrl, object_key: objectKey });
};
