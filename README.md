# همگام (Hamgam)

**سیستم‌عامل هوشمند عملیات فروش برای فروشندگان چندکاناله ایرانی.**

همگام موجودی، SKU، سفارش و مرجوعی را از باسلام، ووکامرس و اینستاگرام در یک هاب واحد یکپارچه می‌کند تا فروشنده‌ی چندکاناله بدون ترس از overselling، رشد کند.

## اسناد پروژه
- [PRD / مستند محصول MVP](docs/prd.md)
- [معماری فنی](docs/architecture.md)
- [معماری و جریان داده](ARCHITECTURE.md)
- [اسکیمای دیتابیس](docs/database-schema.md)
- [مدل تهدید یک‌صفحه‌ای](docs/threat-model.md)
- [لاگ ساختاریافته و ردیابی](docs/logging.md)
- [قواعد منبع حقیقت موجودی](docs/inventory-source-of-truth.md)
- [طرح احراز هویت](docs/auth-plan.md)
- [سازگاری کانال‌ها](docs/channel-compatibility.md)
- [راهنمای پایلوت](docs/pilot-runbook.md) · [برنامهٔ GTM](docs/go-to-market.md) · [چک‌لیست راه‌اندازی](docs/launch-epic.md)
- [برنامهٔ QA و چک‌لیست‌های دستی](docs/qa-plan.md)

## ساختار مخزن

```
backend/    API نود+تایپ‌اسکریپت — inventory idempotent، Order Hub، کانکتورهای Basalam/WooCommerce/Instagram
frontend/   داشبورد RTL Next.js — KPI Cards + Order Hub (با حالت نمایشی/دمو تا اتصال کامل بک‌اند)
docs/       PRD، معماری، اسکیمای دیتابیس
```

## متغیرهای محیطی

همهٔ متغیرهای قابل تنظیم در [`.env.example`](.env.example) ریشه فهرست شده‌اند؛ هیچ مقدار واقعی secret در مخزن نیست. برای توسعهٔ محلی:

```bash
cp .env.example backend/.env        # DATABASE_URL را با دیتابیس محلی تنظیم کنید
cp frontend/.env.example frontend/.env.local
```

## شروع سریع توسعه

```bash
# بک‌اند
cd backend && npm install && cp .env.example .env
npm run migrate   # نیازمند PostgreSQL واقعی — DATABASE_URL را در .env تنظیم کن
npm run dev        # http://localhost:4000  (GET /health)

# فرانت‌اند (در ترمینال جدا)
cd frontend && npm install
npm run dev         # http://localhost:3000 — بدون بک‌اند هم در حالت Demo کار می‌کند
```

برای اتصال فرانت‌اند به بک‌اند واقعی: `NEXT_PUBLIC_API_URL=http://localhost:4000 npm run dev`

## آزمایشگاه فروش (`/studio`)

از دکمهٔ «آزمایشگاه فروش» در داشبورد وارد فروشگاه خیالی «نارنج» شوید. سناریوی شب یلدا را انتخاب کنید و قاعدهٔ اولویت اینستاگرام را روشن و خاموش کنید تا تغییر تخصیص انبار و فهرست برداشت را ببینید. سناریوی تعطیلی تهران هم مسیر جایگزین کرج را نشان می‌دهد.

| قابلیت | الهام از |
| --- | --- |
| محاسبهٔ ظرفیت ساخت بسته از موجودی قطعات، قبل و بعد از تخصیص | [Cin7 Core — WMS](https://help.core.cin7.com/hc/en-us/articles/9034570508687-Using-the-Cin7-Core-Warehouse-Management-System-WMS) |
| آزمایش قاعدهٔ شرطی اولویت و روش ارسال | [ShipStation — Automation Rules](https://help.shipstation.com/hc/en-us/articles/360047475591-Introduction-to-Automation-Rules) |
| تخصیص کل سفارش به انبار نزدیک یا جایگزین | [Linnworks — Order Management](https://www.linnworks.com/solutions/order-management/) |
| چک‌لیست برداشت گروهی بر اساس انبار و قفسه | [Veeqo — Digital Picking](https://help.veeqo.com/en/articles/8306650-digital-picking-overview) |
| تطبیق مبلغ خالص فروش با واریزی فرضی دورهٔ قبل | [A2X — Settlement Reconciliation](https://support.a2xaccounting.com/en/articles/6997538-step-by-step-guide-posting-your-a2x-summaries-to-quickbooks-online-xero-netsuite-or-sage) |

این قابلیت‌ها شبیه‌سازی سمت فرانت‌اند هستند: هیچ درخواست API، تغییر موجودی واقعی، ثبت عملیات ارسال یا اتصال بانکی ندارند. «بازنشانی آزمایش» تنظیمات و تیک‌ها را به حالت اولیه برمی‌گرداند.

## اجرای کامل با Docker (هر سه سرویس)

`docker-compose.yml` سه سرویس را با هم بالا می‌آورد: `db` (PostgreSQL 16)، `backend` (API روی پورت ۴۰۰۰) و `frontend` (داشبورد روی پورت ۳۰۰۰). migrationها هنگام روشن‌شدن بک‌اند اجرا می‌شوند و idempotent هستند (`IF NOT EXISTS`).

```bash
cp .env.docker.example .env      # رمز دیتابیس و پورت‌ها را در .env تنظیم کن
docker compose up -d --build     # ساخت ایمیج‌ها و اجرای همه سرویس‌ها
docker compose ps                # وضعیت و سلامت سرویس‌ها
docker compose logs -f backend   # لاگ API
```

اگر در ترمینال این خطا را دیدید:

```
no configuration file provided: not found
```

یعنی دستور در پوشه‌ای اجرا شده که `docker-compose.yml` در آن نیست (Docker Compose فایل را فقط در پوشهٔ جاری و والدهایش یا با `-f` پیدا می‌کند). راه‌حل قطعی، اجرای اسکریپت راه‌انداز از هر مسیری است:

```bash
./scripts/docker-stack.sh up -d --build
./scripts/docker-stack.sh ps
```

یا اجرا از ریشهٔ مخزن که فایل در آن است:

```bash
cd ~/MyProjects/hamgam
ls docker-compose.yml            # باید همین فایل را ببینید
docker compose -f docker-compose.yml up -d --build
```

نکته: `docker builder prune` فقط کش build را پاک می‌کند و ربطی به پیدا شدن `docker-compose.yml` ندارد؛ خطای «فایل پیدا نشد» را رفع نمی‌کند.

اگر build فرانت‌اند با این خطا متوقف شد:

```text
> next build
sh: next: not found
```

یعنی در مرحلهٔ build، وابستگی‌های `frontend` در دسترس نبوده‌اند. این حالت معمولاً از کش قدیمی `deps` (از نسخهٔ چندمرحله‌ای قبلی Dockerfile) می‌آید. Dockerfile فعلی `npm ci` و `npm run build` را در همان مرحلهٔ build اجرا می‌کند؛ برای پاک‌کردن کش کهنهٔ ایمیج و ساخت دوباره:

```bash
docker compose build --no-cache frontend
docker compose up -d --build
```

اگر خواستید فقط همان سرویس فرانت‌اند بازسازی و اجرا شود:

```bash
docker compose up -d --build frontend
```

پس از آماده‌شدن: داشبورد `http://localhost:3000`، API `http://localhost:4000/health` و دیتابیس `localhost:5432`.

دستورهای روزمره:

```bash
docker compose stop              # توقف بدون حذف داده
docker compose up -d             # اجرای دوباره
docker compose down              # حذف کانتینرها (داده در volume می‌ماند)
docker compose down -v           # حذف کانتینرها و دادهٔ دیتابیس
docker compose up -d --build backend   # بازسازی فقط یک سرویس
```

نکته‌های استقرار:
- ایمیج پایهٔ هر دو سرویس `node:20-alpine` است (هم‌خانوادهٔ Node 20 با CI، با manifest برای amd64 و arm64). اگر Docker خطای `no match for platform in manifest` داد، در `.env` مقدار `NODE_IMAGE=node:20-alpine` را بگذار (یا `docker pull node:20-alpine` و `docker builder prune`) و دوباره build کن؛ می‌توانی ایمیج دیگری مثل `node:20.19-alpine` هم بدهی.
- `NEXT_PUBLIC_API_URL` هنگام **ساخت ایمیج** فرانت‌اند داخل bundle قرار می‌گیرد؛ برای دامنهٔ واقعی مقدار آن را در `.env` بگذار و فرانت‌اند را دوباره build کن. آدرسی که می‌گذاری باید از **مرورگر کاربر** قابل دسترسی باشد، نه فقط داخل شبکهٔ Docker.
- `CORS_ORIGIN` دامنه‌های مجاز مرورگر را کنترل می‌کند (با کاما جدا شود، یا `*`). برای دامنهٔ واقعی باید همان origin داشبورد باشد.
- بک‌اند و فرانت‌اند با کاربر غیر root (`node`) اجرا می‌شوند و هر دو healthcheck دارند؛ فرانت‌اند تا سالم‌شدن بک‌اند و بک‌اند تا آماده‌شدن دیتابیس صبر می‌کند.

## قابلیت‌های عملیاتی (نسخهٔ رقابتی)

پنج قابلیتی که رقبای ایرانی و بین‌المللی (هم‌سلام، کورسل، بلنسیفای، Cin7 Core، Linnworks) به‌عنوان محور محصول ارائه می‌دهند، به همگام اضافه شده است:

| قابلیت | مسیر API | کاربرد |
|---|---|---|
| پیشنهاد تأمین و سفارش خرید | `GET /api/purchasing/suggestions`، `GET/POST /api/purchasing/orders`، `POST /api/purchasing/orders/:id/items/:itemId/receive` | مقدار پیشنهادی از فروش ۳۰ روز، موجودی و کالای در راه محاسبه می‌شود؛ ثبت ورود کالا موجودی را افزایش و کانال‌ها را همگام می‌کند |
| گزارش اختلاف کانال‌ها | `GET /api/listing-health` | اختلاف موجودی، آگهی غیرفعال با موجودی، آگهی فعال بدون موجودی، کالای بدون تطبیق و همگام‌سازی قدیمی را نشان می‌دهد |
| گردش کار تحویل سفارش | `PATCH /api/orders/:orderId/status` | سفارش از جدید → آماده‌سازی → ارسال (با کد رهگیری) → تحویل؛ لغو سفارش موجودی کسرشده را برمی‌گرداند |
| تحلیل سرعت فروش | `GET /api/analytics/velocity` | فروش، درآمد، روزهای پوشش موجودی و تفکیک پرفروش/کند/راکد |
| بینش مشتریان | `GET /api/analytics/customers` | تجمیع سفارش‌ها بر اساس شماره، مشتریان برتر و نرخ خرید تکراری |

همهٔ این‌ها در داشبورد زیر بخش «عملیات» با تب‌های فارسی در دسترس‌اند. migration جدید `backend/migrations/002_operations.sql` است و idempotent اجرا می‌شود.

## تست

```bash
cd backend  && npm ci && npm run lint && npm test && npm run typecheck && npm run build
cd frontend && npm ci && npm run lint && npm test && npm run typecheck && npm run build
```

تست‌های بک‌اند به PostgreSQL واقعی نیاز ندارند (از `pg-mem` برای اجرای SQL واقعی migration بدون سرور دیتابیس استفاده می‌شود). تست‌های فرانت‌اند با jsdom اجرا می‌شوند، نه مرورگر واقعی. همین بررسی‌ها برای push و pull request به شاخهٔ `main` در GitHub Actions نیز اجرا می‌شوند. CodeQL تحلیل ایستای JavaScript/TypeScript را روی همان رویدادها و هر هفته اجرا می‌کند؛ Dependabot نیز وابستگی‌های npm هر دو workspace را هفتگی بررسی می‌کند.

در CI علاوه بر lint/test/typecheck/build دو بررسی امنیتی هم اجرا می‌شود: `gitleaks` برای جلوگیری از ورود secret به مخزن و `anchore/sbom-action` برای تولید و آپلود SBOM (CycloneDX JSON) به‌عنوان artifact.

## مسیرهای تازه‌تر sync، onboarding و ممیزی

| مسیر | کاربرد |
|---|---|
| `GET /api/connectors/catalog` | مشخصات کانال‌ها و فیلدهای credential لازم برای اتصال |
| `POST /api/connectors/:channelCode/connect` · `POST /api/connectors/:connectionId/disconnect` | چرخهٔ عمر اتصال کانال |
| `POST /api/connectors/:connectionId/listings/import` · `POST /api/connectors/:connectionId/orders/import` | واردسازی اولیهٔ آگهی و سفارش |
| `GET /api/sync/metrics` · `GET /api/sync/jobs/:jobId` · `POST /api/sync/jobs/:jobId/retry` | متریک همگام‌سازی، مشاهدهٔ job و تلاش مجدد idempotent |
| `POST /api/sync/reconcile` | پیش‌نمایش/اعمال همگام‌سازی مجدد آگهی‌ها با موجودی اصلی |
| `GET /api/orders/:orderId/history` | تاریخچهٔ تغییرات وضعیت سفارش |
| `POST/GET /api/skus` | ساخت و فهرست SKU برای onboarding و موجودی اولیه |

مسیرهای قبلی (`POST /api/sync/inventory/:skuId`، `POST /api/returns`، `PATCH /api/orders/:orderId/status` و ...) حفظ شده‌اند. گزارش‌های ساختاریافته به‌صورت JSON در stdout چاپ می‌شوند و `x-request-id`/`x-trace-id` را در پاسخ echo می‌کنند — جزئیات در [`docs/logging.md`](docs/logging.md).

## ارزیابی امنیت و AI

این MVP هنوز احراز هویت واقعی ندارد و `sellerId` از caller دریافت می‌شود؛ پیش از استقرار عمومی باید session/JWT، کنترل دسترسی، محافظت CSRF و رمزنگاری credentials کانال اضافه شود. matching فعلی قانون‌محور و قابل‌تأیید توسط فروشنده است و از مدل AI مولد یا دادهٔ آموزشی استفاده نمی‌کند؛ بنابراین دادهٔ کاربر برای آموزش مدل خارجی ارسال نمی‌شود. جزئیات تهدیدها و مرزهای اعتماد در [ARCHITECTURE.md](ARCHITECTURE.md) ثبت شده است.

## محدودیت‌ها و ریسک‌های باقی‌مانده
- **Basalam connector**: مسیرهای REST بر پایه فرض مستند در `docs/architecture.md` هستند و با اکانت واقعی/Sandbox تأیید نشده‌اند (جزئیات در `backend/src/connectors/basalam.ts`).
- **AI SKU Matching** (F4 در PRD): موتور تطبیق قانون‌محور با امتیازدهی و تأیید/رد فروشنده پیاده‌سازی شده است، اما مدل زبانی/یادگیری ماشین واقعی برای تطبیق وجود ندارد؛ ستون‌های `channel_listing.match_status` و جدول `sku_match_suggestion` محل توسعهٔ آیندهٔ آن هستند.
- **Auth واقعی** پیاده نشده؛ فعلاً `sellerId` به‌صورت پارامتر/مقدار دمو استفاده می‌شود.
- **Next.js 14.2.35** (آخرین پچ امن خط 14) چند CVE شناخته‌شده دارد که فقط در Next 15/16 (major) رفع شده‌اند؛ جزئیات در `frontend/README.md`.
- **احراز هویت و رمزنگاری**: auth واقعی وجود ندارد و credentials کانال‌ها رمزنگاری‌نشده‌اند؛ پیش از استقرار عمومی [طرح احراز هویت](docs/auth-plan.md) باید اجرا شود.
- **محدودیت‌های کانال‌ها و محصول**: جدول دقیق در [docs/channel-compatibility.md](docs/channel-compatibility.md)؛ ارسال خودکار کد رهگیری به کانال‌ها و چند انبار پشتیبانی نمی‌شود.

## مجوز

این پروژه تحت مجوز [MIT](LICENSE) منتشر می‌شود.
