const { randomFillSync } = require('node:crypto');

const url = process.env.INGEST_URL;
const uploadUrl = process.env.UPLOAD_URL;
const apiKey = process.env.API_KEY;
const cameraInterval = Number(process.env.CAMERA_INTERVAL_MS);
const duration = Number(process.env.DURATION_MIN);

if (!url || !apiKey) {
  console.error('Потрібні змінні INGEST_URL і API_KEY');
  process.exit(1);
}

const sensors = [
  {
    id: 'temp-001',
    type: 'temperature',
    unit: 'C',
    min: -10,
    max: 35,
    interval: Number(process.env.TEMPERATURE_INTERVAL_MS),
    location: { lat: 49.8397, lon: 24.0297 },
  },
  {
    id: 'hum-001',
    type: 'humidity',
    unit: '%',
    min: 20,
    max: 90,
    interval: Number(process.env.HUMIDITY_INTERVAL_MS),
    location: { lat: 49.8419, lon: 24.0315 },
  },
  {
    id: 'lux-001',
    type: 'illuminance',
    unit: 'lx',
    min: 0,
    max: 1000,
    interval: Number(process.env.ILLUMINANCE_INTERVAL_MS),
    location: { lat: 49.8355, lon: 24.0144 },
  },
];

const camera = { id: 'cam-001', location: { lat: 49.8402, lon: 24.0261 } };

for (const sensor of sensors) {
  if (!(sensor.interval >= 20 && sensor.interval <= 100)) {
    console.error(`${sensor.id}: інтервал має бути від 20 до 100 мс`);
    process.exit(1);
  }
}

if (uploadUrl && !(cameraInterval >= 10000 && cameraInterval <= 30000)) {
  console.error(`${camera.id}: інтервал має бути від 10000 до 30000 мс`);
  process.exit(1);
}

if (!(duration >= 5 && duration <= 10)) {
  console.error('DURATION_MIN має бути від 5 до 10');
  process.exit(1);
}

let sent = 0;
let errors = 0;

async function post(message) {
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-api-key': apiKey },
    body: JSON.stringify(message),
  });
  await res.text();
  if (res.status !== 202) {
    throw new Error(`ingest ${res.status}`);
  }
}

async function send(sensor) {
  try {
    await post({
      sensor_id: sensor.id,
      sensor_type: sensor.type,
      value: Number((sensor.min + Math.random() * (sensor.max - sensor.min)).toFixed(2)),
      unit: sensor.unit,
      location: sensor.location,
      measured_at: new Date().toISOString(),
    });
    sent++;
  } catch {
    errors++;
  }
}

function makeImage() {
  const width = 320;
  const height = 240;
  const image = Buffer.alloc(54 + width * height * 3);
  image.write('BM', 0);
  image.writeUInt32LE(image.length, 2);
  image.writeUInt32LE(54, 10);
  image.writeUInt32LE(40, 14);
  image.writeInt32LE(width, 18);
  image.writeInt32LE(height, 22);
  image.writeUInt16LE(1, 26);
  image.writeUInt16LE(24, 28);
  randomFillSync(image, 54);
  return image;
}

async function sendSnapshot() {
  const measuredAt = new Date().toISOString();
  try {
    const res = await fetch(uploadUrl, { method: 'POST', headers: { 'x-api-key': apiKey } });
    if (res.status !== 200) {
      throw new Error(`upload ${res.status}`);
    }
    const { upload_url, object_key } = await res.json();

    const image = makeImage();
    const put = await fetch(upload_url, {
      method: 'PUT',
      headers: { 'content-type': 'image/bmp' },
      body: image,
    });
    await put.text();
    if (put.status !== 200) {
      throw new Error(`s3 ${put.status}`);
    }

    await post({
      sensor_id: camera.id,
      sensor_type: 'camera',
      value: image.length,
      unit: 'B',
      object_key,
      location: camera.location,
      measured_at: measuredAt,
    });
    sent++;
  } catch {
    errors++;
  }
}

for (const sensor of sensors) {
  setInterval(() => send(sensor), sensor.interval);
}

if (uploadUrl) {
  setInterval(sendSnapshot, cameraInterval);
}

setInterval(() => {
  console.log(`${new Date().toISOString()} надіслано=${sent} помилок=${errors}`);
}, 5000);

setTimeout(() => {
  console.log(`${new Date().toISOString()} завершено: надіслано=${sent} помилок=${errors}`);
  process.exit(0);
}, duration * 60000);
