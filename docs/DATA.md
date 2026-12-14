# Зберігання і запит історії

## Таблиця

```sql
CREATE TABLE measurements (
  sensor_id   text             NOT NULL,
  sensor_type text             NOT NULL,
  value       double precision NOT NULL,
  unit        text             NOT NULL,
  lat         double precision NOT NULL,
  lon         double precision NOT NULL,
  measured_at timestamptz      NOT NULL,
  is_anomaly  boolean          NOT NULL,
  object_key  text,
  PRIMARY KEY (sensor_id, measured_at)
)
```

Таблиця одна для всіх типів, бо поля в них однакові. Камера додає лише необов'язковий
`object_key`. Так обробник має один `INSERT`, історія — один запит, а новий тип з тими
самими полями не потребує зміни схеми. Окремі таблиці варто робити, коли типи мають
багато різних полів.

Первинний ключ `(sensor_id, measured_at)` водночас є індексом для запиту історії. Записи
в ньому відсортовані за датчиком, а всередині датчика — за часом. Тому база одразу
знаходить потрібний датчик, читає діапазон з кінця і зупиняється після `limit` рядків.

## Запит історії

`GET /sensors/{sensor_id}/history?from=…&to=…&limit=…` із заголовком `x-api-key`.
`from` і `to` обов'язкові (ISO 8601), `limit` — від 1 до 1000, за замовчуванням 100.
Записи йдуть від нових до старих.

```bash
curl -H "x-api-key: $API_KEY" \
  "$API_URL/sensors/temp-001/history?from=2026-12-10T12:00:00Z&to=2026-12-10T13:00:00Z&limit=2"
```

```json
[
  {
    "sensor_id": "temp-001",
    "sensor_type": "temperature",
    "value": 31.42,
    "unit": "C",
    "location": { "lat": 49.8397, "lon": 24.0297 },
    "measured_at": "2026-12-10T12:59:59.981Z",
    "is_anomaly": true
  },
  {
    "sensor_id": "temp-001",
    "sensor_type": "temperature",
    "value": 22.07,
    "unit": "C",
    "location": { "lat": 49.8397, "lon": 24.0297 },
    "measured_at": "2026-12-10T12:59:59.931Z",
    "is_anomaly": false
  }
]
```

## Як функції підключаються до бази

Функції не відкривають з'єднання з PostgreSQL, а надсилають SQL через Data API — HTTPS-сервіс
AWS. З Terraform функції отримують ARN кластера, ARN секрету і назву бази. Пароль AWS
згенерував сам і зберігає в Secrets Manager, тож у коді й репозиторії його немає. Доступ
дає IAM-роль функції, а VPC не потрібна.

## Чому кількість з'єднань — обмеження для serverless

Кожен паралельний екземпляр функції відкриває своє з'єднання, а під навантаженням
екземплярів можуть бути сотні. PostgreSQL дозволяє обмежену кількість з'єднань, і кожне
займає пам'ять сервера. Коли з'єднання закінчуються, нові запити падають. До того ж
функції живуть недовго, тож з'єднання постійно відкриваються заново, а це повільно.
Data API знімає проблему, бо з'єднаннями керує AWS. Інші варіанти — RDS Proxy або
обмеження паралельності функції.

## Перевірка

Історія `temp-001`:

![Історія](img/history-sql.png)
