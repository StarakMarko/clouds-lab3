const { SQSClient, SendMessageCommand } = require('@aws-sdk/client-sqs');

const sqs = new SQSClient();
const TYPES = ['temperature', 'humidity', 'illuminance', 'camera'];
const ISO_UTC = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?Z$/;

function validate(m) {
  if (typeof m !== 'object' || m === null) return 'body must be a JSON object';
  if (typeof m.sensor_id !== 'string' || m.sensor_id === '') return 'sensor_id must be a non-empty string';
  if (!TYPES.includes(m.sensor_type)) return `sensor_type must be one of: ${TYPES.join(', ')}`;
  if (typeof m.value !== 'number') return 'value must be a number';
  if (typeof m.unit !== 'string' || m.unit === '') return 'unit must be a non-empty string';
  if (m.sensor_type === 'camera' && (typeof m.object_key !== 'string' || m.object_key === '')) return 'object_key must be a non-empty string for camera';
  if (typeof m.location !== 'object' || m.location === null) return 'location must be an object';
  if (typeof m.location.lat !== 'number' || typeof m.location.lon !== 'number') return 'location.lat and location.lon must be numbers';
  if (!ISO_UTC.test(m.measured_at) || Number.isNaN(Date.parse(m.measured_at))) return 'measured_at must be an ISO 8601 UTC timestamp';
  return null;
}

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

  let message;
  try {
    message = JSON.parse(event.body);
  } catch {
    return reply(400, { error: 'body must be valid JSON' });
  }

  const error = validate(message);
  if (error) {
    return reply(400, { error });
  }

  const result = await sqs.send(
    new SendMessageCommand({
      QueueUrl: process.env.QUEUE_URL,
      MessageBody: event.body,
    }),
  );

  return reply(202, { message_id: result.MessageId });
};
