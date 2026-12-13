const { RDSDataClient, ExecuteStatementCommand } = require('@aws-sdk/client-rds-data');
const { DynamoDBClient } = require('@aws-sdk/client-dynamodb');
const { DynamoDBDocumentClient, QueryCommand } = require('@aws-sdk/lib-dynamodb');
const { S3Client, GetObjectCommand } = require('@aws-sdk/client-s3');
const { getSignedUrl } = require('@aws-sdk/s3-request-presigner');

const db = new RDSDataClient();
const dynamo = DynamoDBDocumentClient.from(new DynamoDBClient());
const s3 = new S3Client();

const SELECT = `
  SELECT sensor_id, sensor_type, value, unit, lat, lon, is_anomaly, object_key,
         to_char(measured_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS measured_at
  FROM measurements
  WHERE sensor_id = :sensor_id
    AND measured_at >= CAST(:from AS timestamptz)
    AND measured_at <= CAST(:to AS timestamptz)
  ORDER BY measured_at DESC
  LIMIT :limit`;

function reply(statusCode, body) {
  return {
    statusCode,
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  };
}

async function fromSql(sensorId, from, to, limit) {
  const result = await db.send(
    new ExecuteStatementCommand({
      resourceArn: process.env.DB_CLUSTER_ARN,
      secretArn: process.env.DB_SECRET_ARN,
      database: process.env.DB_NAME,
      sql: SELECT,
      formatRecordsAs: 'JSON',
      parameters: [
        { name: 'sensor_id', value: { stringValue: sensorId } },
        { name: 'from', value: { stringValue: from } },
        { name: 'to', value: { stringValue: to } },
        { name: 'limit', value: { longValue: limit } },
      ],
    }),
  );

  return JSON.parse(result.formattedRecords).map((r) => ({
    sensor_id: r.sensor_id,
    sensor_type: r.sensor_type,
    value: r.value,
    unit: r.unit,
    location: { lat: r.lat, lon: r.lon },
    measured_at: r.measured_at,
    is_anomaly: r.is_anomaly,
    ...(r.object_key && { object_key: r.object_key }),
  }));
}

async function fromNosql(sensorId, from, to, limit) {
  const result = await dynamo.send(
    new QueryCommand({
      TableName: process.env.RAW_TABLE,
      KeyConditionExpression: 'sensor_id = :id AND measured_at BETWEEN :from AND :to',
      ExpressionAttributeValues: { ':id': sensorId, ':from': from, ':to': to },
      ScanIndexForward: false,
      Limit: limit,
    }),
  );

  return result.Items;
}

async function withImageUrl(item) {
  if (!item.object_key) {
    return item;
  }
  const imageUrl = await getSignedUrl(
    s3,
    new GetObjectCommand({ Bucket: process.env.BUCKET, Key: item.object_key }),
    { expiresIn: 300 },
  );
  return { ...item, image_url: imageUrl };
}

exports.handler = async (event) => {
  if (event.headers['x-api-key'] !== process.env.API_KEY) {
    return reply(401, { error: 'invalid api key' });
  }

  const query = event.queryStringParameters || {};
  const from = new Date(query.from);
  const to = new Date(query.to);
  const limit = query.limit === undefined ? 100 : Number(query.limit);
  const source = query.source === undefined ? 'sql' : query.source;

  if (Number.isNaN(from.getTime()) || Number.isNaN(to.getTime())) {
    return reply(400, { error: 'from and to must be ISO 8601 timestamps' });
  }
  if (!Number.isInteger(limit) || limit < 1 || limit > 1000) {
    return reply(400, { error: 'limit must be an integer from 1 to 1000' });
  }
  if (source !== 'sql' && source !== 'nosql') {
    return reply(400, { error: 'source must be sql or nosql' });
  }

  const read = source === 'nosql' ? fromNosql : fromSql;
  const items = await read(event.pathParameters.sensor_id, from.toISOString(), to.toISOString(), limit);

  return reply(200, await Promise.all(items.map(withImageUrl)));
};
