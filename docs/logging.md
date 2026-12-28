# لاگ‌های ساختاریافته و ردیابی

بک‌اند برای هر درخواست HTTP یک خط JSON و برای هر عملیات پایگاه‌داده (در صورت فعال بودن) یک خط JSON چاپ می‌کند. هیچ SDK خارجی لازم نیست.

## متغیرهای محیطی

| متغیر | پیش‌فرض | توضیح |
|---|---|---|
| `LOG_REQUESTS` | فعال خارج از تست | `false` برای خاموش‌کردن لاگ درخواست/DB |

## قالب خط درخواست (`http.request`)

```json
{
  "level": "info",
  "msg": "http.request",
  "method": "GET",
  "path": "/api/orders",
  "status": 200,
  "durationMs": 42,
  "requestId": "3f1c…",
  "traceId": "4bf92f3577b34da6a3ce929d0e0e4736",
  "sellerId": "00000000-0000-0000-0000-000000000000",
  "timestamp": "2026-12-28T00:00:00.000Z"
}
```

- `requestId` از هدر `x-request-id` گرفته می‌شود و در پاسخ echo می‌شود؛ اگر نباشد UUID تازه‌ای ساخته می‌شود.
- `traceId` از `traceparent` (W3C) استخراج و به‌عنوان `x-trace-id` برگردانده می‌شود تا با OpenTelemetry/پروکسی‌های توزیع‌شده هم‌خوان باشد.
- پاسخ‌های ۵xx با `level: "error"` و بقیه با `info` ثبت می‌شوند.
- query string از `path` حذف می‌شود تا پارامترهای حساس در لاگ نیفتند؛ بدنهٔ درخواست، هدر Authorization و شمارهٔ مشتری هرگز لاگ نمی‌شوند.

## قالب خط پایگاه‌داده (`db.query`)

```json
{"level":"info","msg":"db.query","operation":"listOrders","durationMs":12,"timestamp":"2026-12-28T00:00:00.000Z"}
```

## پیشنهاد برای محیط تولید

- جمع‌آوری stdout در سرویس متمرکز (Loki/ELK/CloudWatch) با نگهداری زمان‌دار.
- فیلتر `msg` روی `http.request`/`db.query` و گروه‌بندی خطاها بر اساس `path` و `status`.
- هشدار روی نرخ پاسخ‌های ۵xx و مدت‌زمان درخواست‌ها.
