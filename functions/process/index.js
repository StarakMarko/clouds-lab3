const { RDSDataClient, ExecuteStatementCommand } = require('@aws-sdk/client-rds-data');
const { DynamoDBClient } = require('@aws-sdk/client-dynamodb');
const { DynamoDBDocumentClient, PutCommand } = require('@aws-sdk/lib-dynamodb');

const db = new RDSDataClient();
const dynamo = DynamoDBDocumentClient.from(new DynamoDBClient());

const RULES = {
  temperature: { unit: 'C', min: 15, max: 30 },
  humidity: { unit: '%', min: 30, max: 70 },
  illuminance: { unit: 'lx', min: 100, max: 800 },
  camera: { unit: 'B', min: 1, max: 1048576 },
};

const INSERT = `
  INSERT INTO measurements (sensor_id, sensor_type, value, unit, lat, lon, measured_at, is_anomaly, object_key)
  VALUES (:sensor_id, :sensor_type, :value, :unit, :lat, :lon, CAST(:measured_at AS timestamptz), :is_anomaly, :object_key)
  ON CONFLICT (sensor_id, measured_at) DO NOTHING`;

function checkMeasurement(m) {
  const rule = RULES[m.sensor_type];
  if (!rule) {
    throw new Error(`unknown sensor_type ${m.sensor_type}`);
  }
  if (m.unit !== rule.unit) {
    throw new Error(`${m.sensor_type} expects unit ${rule.unit}, got ${m.unit}`);
  }
  return m.value < rule.min || m.value > rule.max;
}

async function saveRaw(m) {
  await dynamo.send(
    new PutCommand({
      TableName: process.env.RAW_TABLE,
      Item: { ...m, measured_at: new Date(m.measured_at).toISOString() },
    }),
  );
}

async function save(m, isAnomaly) {
  await db.send(
    new ExecuteStatementCommand({
      resourceArn: process.env.DB_CLUSTER_ARN,
      secretArn: process.env.DB_SECRET_ARN,
      database: process.env.DB_NAME,
      sql: INSERT,
      parameters: [
        { name: 'sensor_id', value: { stringValue: m.sensor_id } },
        { name: 'sensor_type', value: { stringValue: m.sensor_type } },
        { name: 'value', value: { doubleValue: m.value } },
        { name: 'unit', value: { stringValue: m.unit } },
        { name: 'lat', value: { doubleValue: m.location.lat } },
        { name: 'lon', value: { doubleValue: m.location.lon } },
        { name: 'measured_at', value: { stringValue: m.measured_at } },
        { name: 'is_anomaly', value: { booleanValue: isAnomaly } },
        { name: 'object_key', value: m.object_key === undefined ? { isNull: true } : { stringValue: m.object_key } },
      ],
    }),
  );
}

exports.handler = async (event) => {
  const batchItemFailures = [];

  for (const record of event.Records) {
    try {
      const m = JSON.parse(record.body);
      await saveRaw(m);
      const isAnomaly = checkMeasurement(m);
      await save(m, isAnomaly);
      console.log(`${m.sensor_id} ${m.value} ${m.unit} anomaly=${isAnomaly}`);
    } catch (err) {
      console.error(`message ${record.messageId} failed: ${err.message}`);
      batchItemFailures.push({ itemIdentifier: record.messageId });
    }
  }

  return { batchItemFailures };
};
