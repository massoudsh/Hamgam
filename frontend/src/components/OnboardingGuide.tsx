"use client";

import { useEffect, useId, useMemo, useState, type FormEvent } from "react";
import type { ApiClient } from "@/lib/apiClient";
import { formatNumber } from "@/lib/format";
import { syncErrorCopy } from "@/lib/syncErrors";
import type { ChannelCatalogItem, ChannelConnection, SkuListRow } from "@/lib/types";

interface OnboardingGuideProps {
  client: ApiClient;
  connections: ChannelConnection[];
  isDemo: boolean;
  onRefresh: () => void;
}

type StepNumber = 1 | 2 | 3 | 4 | 5;

interface StepDefinition {
  number: StepNumber;
  title: string;
  summary: string;
}

const STEPS: StepDefinition[] = [
  { number: 1, title: "اتصال کانال", summary: "کلید دسترسی کانال فروش را وارد کنید." },
  { number: 2, title: "کالا و موجودی اولیه", summary: "کالای اصلی و موجودی آغازین را تعریف کنید." },
  { number: 3, title: "دریافت آگهی‌ها", summary: "آگهی‌های کانال را وارد کنید و تطبیق دهید." },
  { number: 4, title: "دریافت سفارش‌ها", summary: "سفارش‌های اخیر را بدون ایجاد رکورد تکراری وارد کنید." },
  { number: 5, title: "آمادهٔ فروش", summary: "وضعیت همگام‌سازی و قدم‌های بعدی را ببینید." }
];

const CREDENTIAL_LABELS: Record<string, { label: string; hint: string; secret?: boolean }> = {
  siteUrl: {
    label: "آدرس سایت فروشگاه",
    hint: "نشانی کامل با https و بدون اسلش انتهایی؛ مثلاً https://shop.example.com"
  },
  consumerKey: {
    label: "Consumer Key",
    hint: "کلید REST ووکامرس با دسترسی خواندن و نوشتن محصولات و سفارش‌ها."
  },
  consumerSecret: {
    label: "Consumer Secret",
    hint: "کلید محرمانهٔ REST؛ این مقدار ذخیره یا نمایش داده نمی‌شود.",
    secret: true
  },
  accessToken: {
    label: "Access Token",
    hint: "توکن دسترسی API کانال؛ این مقدار ذخیره یا نمایش داده نمی‌شود.",
    secret: true
  }
};

interface ListingImportResult {
  imported: number;
  updated: number;
  skipped: number;
  listings?: Array<{ matchStatus: string }>;
}

interface OrderImportResult {
  pulled: number;
  created: number;
  duplicate: number;
  outOfStockSkuIds: string[];
}

function fieldLabel(field: string): string {
  return CREDENTIAL_LABELS[field]?.label ?? field;
}

function fieldHint(field: string): string {
  return CREDENTIAL_LABELS[field]?.hint ?? "این مقدار فقط برای اتصال به کانال استفاده می‌شود.";
}

export function OnboardingGuide({ client, connections, isDemo, onRefresh }: OnboardingGuideProps) {
  const ids = useId();
  const [step, setStep] = useState<StepNumber>(1);
  const [catalog, setCatalog] = useState<ChannelCatalogItem[]>([]);
  const [catalogLoading, setCatalogLoading] = useState(true);
  const [selectedCode, setSelectedCode] = useState("");
  const [credentials, setCredentials] = useState<Record<string, string>>({});
  const [connectionId, setConnectionId] = useState("");
  const [connectedLocally, setConnectedLocally] = useState<{ id: string; displayName: string } | null>(null);
  const [skus, setSkus] = useState<SkuListRow[]>([]);
  const [skusLoading, setSkusLoading] = useState(true);
  const [skuForm, setSkuForm] = useState({
    internalCode: "",
    canonicalTitle: "",
    initialStock: "0",
    lowStockThreshold: "3"
  });
  const [listingResult, setListingResult] = useState<ListingImportResult | null>(null);
  const [orderResult, setOrderResult] = useState<OrderImportResult | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ tone: "ok" | "error" | "info"; text: string } | null>(null);

  useEffect(() => {
    let cancelled = false;
    Promise.all([client.getChannelCatalog(), client.getSkus()]).then(([catalogResult, skuResult]) => {
      if (cancelled) return;
      setCatalog(catalogResult.data);
      setSelectedCode((current) => current || catalogResult.data[0]?.code || "");
      setSkus(skuResult.data);
      setCatalogLoading(false);
      setSkusLoading(false);
    });
    return () => {
      cancelled = true;
    };
  }, [client]);

  useEffect(() => {
    if (connectionId) return;
    const available = connections.find(
      (connection) => !connection.disconnectedAt && connection.status !== "disconnected"
    );
    if (available) setConnectionId(available.id);
  }, [connections, connectionId]);

  const selectedChannel = useMemo(
    () => catalog.find((channel) => channel.code === selectedCode),
    [catalog, selectedCode]
  );
  const selectedConnection = useMemo(
    () => connections.find((connection) => connection.id === connectionId) ?? null,
    [connections, connectionId]
  );
  const credentialFields = selectedChannel?.credentialFields ?? [];
  const credentialsReady = credentialFields.every((field) => (credentials[field] ?? "").trim().length > 0);

  function showError(err: unknown) {
    const copy = syncErrorCopy(err instanceof Error ? err.message : null);
    setNotice({ tone: "error", text: `${copy.title}؛ ${copy.guidance}` });
  }

  async function connectSelectedChannel(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selectedChannel || isDemo) return;
    if (!credentialsReady) {
      setNotice({ tone: "error", text: "برای اتصال، همهٔ فیلدهای دسترسی کانال را کامل کنید." });
      return;
    }
    setBusy("connect");
    setNotice(null);
    try {
      const payload = Object.fromEntries(
        credentialFields.map((field) => [field, credentials[field].trim()])
      );
      const connection = await client.connectChannel(selectedChannel.code, payload);
      setConnectionId(connection.id);
      setConnectedLocally({ id: connection.id, displayName: connection.displayName });
      setCredentials({});
      setNotice({ tone: "ok", text: `${selectedChannel.displayName} با موفقیت وصل شد. حالا کالای اصلی را تعریف کنید.` });
      setStep(2);
      onRefresh();
    } catch (err) {
      showError(err);
    } finally {
      setBusy(null);
    }
  }

  async function createMasterSku(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (isDemo) return;
    const internalCode = skuForm.internalCode.trim();
    const canonicalTitle = skuForm.canonicalTitle.trim();
    const initialStock = Number(skuForm.initialStock);
    const lowStockThreshold = Number(skuForm.lowStockThreshold);
    if (!internalCode || !canonicalTitle) {
      setNotice({ tone: "error", text: "کد کالا و نام کالا را وارد کنید." });
      return;
    }
    if (
      !Number.isInteger(initialStock) ||
      initialStock < 0 ||
      !Number.isInteger(lowStockThreshold) ||
      lowStockThreshold < 0
    ) {
      setNotice({ tone: "error", text: "موجودی و حد هشدار باید عدد صحیح صفر یا بیشتر باشند." });
      return;
    }
    setBusy("sku");
    setNotice(null);
    try {
      const created = await client.createSku({ internalCode, canonicalTitle, initialStock, lowStockThreshold });
      setSkus((current) => [created, ...current]);
      setSkuForm({ internalCode: "", canonicalTitle: "", initialStock: "0", lowStockThreshold: "3" });
      setNotice({ tone: "ok", text: "کالای اصلی و موجودی اولیه ثبت شد. اکنون آگهی‌های کانال را دریافت کنید." });
      setStep(3);
    } catch (err) {
      showError(err);
    } finally {
      setBusy(null);
    }
  }

  async function importListings() {
    if (isDemo || !connectionId) return;
    setBusy("listings");
    setNotice(null);
    try {
      const result = await client.importChannelListings(connectionId);
      setListingResult(result);
      const unmatched = result.listings?.filter((listing) => listing.matchStatus === "unmatched").length;
      setNotice({
        tone: "ok",
        text:
          unmatched && unmatched > 0
            ? `${formatNumber(result.imported)} آگهی جدید دریافت شد؛ ${formatNumber(unmatched)} آگهی هنوز به کالای اصلی وصل نشده است.`
            : `${formatNumber(result.imported)} آگهی جدید دریافت شد و ${formatNumber(result.updated)} آگهی به‌روزرسانی شد.`
      });
      onRefresh();
    } catch (err) {
      showError(err);
    } finally {
      setBusy(null);
    }
  }

  async function importOrders() {
    if (isDemo || !connectionId) return;
    setBusy("orders");
    setNotice(null);
    try {
      const result = await client.importChannelOrders(connectionId);
      setOrderResult(result);
      setNotice({
        tone: "ok",
        text: `${formatNumber(result.created)} سفارش جدید ثبت شد و ${formatNumber(result.duplicate)} سفارش قبلاً ثبت شده بود.`
      });
      onRefresh();
    } catch (err) {
      showError(err);
    } finally {
      setBusy(null);
    }
  }

  const activeConnection = selectedConnection ?? connections.find(
    (connection) => !connection.disconnectedAt && connection.status !== "disconnected"
  ) ?? (connectedLocally
    ? { id: connectedLocally.id, displayName: connectedLocally.displayName, disconnectedAt: null }
    : null);
  const hasUsableConnection = Boolean(activeConnection && !activeConnection.disconnectedAt);

  return (
    <section className="onboarding-guide" id="onboarding" aria-labelledby="onboarding-title">
      <div className="section-heading">
        <div>
          <p className="eyebrow">راه‌اندازی گام‌به‌گام</p>
          <h2 id="onboarding-title">شروع سریع فروش چندکاناله</h2>
        </div>
        <span className="result-count">
          مرحلهٔ {formatNumber(step)} از {formatNumber(STEPS.length)}
        </span>
      </div>
      <p className="ops-intro">
        پنج قدم کوتاه تا دریافت سفارش‌ها و همگام‌سازی موجودی. می‌توانید هر زمان بین مرحله‌ها جابه‌جا شوید.
      </p>
      {isDemo && (
        <p className="onboarding-demo-note" role="note">
          در حالت نمایشی می‌توانید مراحل را ببینید؛ برای اتصال واقعی و ثبت اطلاعات، سرویس پشتیبان باید در دسترس باشد.
        </p>
      )}

      <ol className="onboarding-steps" aria-label="مراحل راه‌اندازی">
        {STEPS.map((item) => (
          <li key={item.number}>
            <button
              type="button"
              className={`onboarding-step ${step === item.number ? "onboarding-step-active" : ""}`}
              aria-current={step === item.number ? "step" : undefined}
              onClick={() => {
                setStep(item.number);
                setNotice(null);
              }}
            >
              <span className="onboarding-step-number" aria-hidden="true">{formatNumber(item.number)}</span>
              <span>
                <strong>{item.title}</strong>
                <small>{item.summary}</small>
              </span>
            </button>
          </li>
        ))}
      </ol>

      <div className="onboarding-panel" role="region" aria-label={`مرحلهٔ ${formatNumber(step)}: ${STEPS[step - 1].title}`}>
        {step === 1 && (
          <div className="onboarding-step-body">
            <h3 className="ops-subheading">کانال فروش را انتخاب و وصل کنید</h3>
            {hasUsableConnection && (
              <p className="onboarding-current" role="status">
                کانال «{activeConnection?.displayName}» هم‌اکنون متصل است. می‌توانید همین اتصال را ادامه دهید یا کانال دیگری اضافه کنید.
              </p>
            )}
            {catalogLoading ? (
              <p className="panel-empty" role="status">در حال دریافت فهرست کانال‌ها…</p>
            ) : (
              <div className="onboarding-channel-grid" role="radiogroup" aria-label="انتخاب کانال فروش">
                {catalog.map((channel) => (
                  <label key={channel.code} className={`onboarding-channel ${selectedCode === channel.code ? "onboarding-channel-active" : ""}`}>
                    <input
                      type="radio"
                      name={`${ids}-channel`}
                      value={channel.code}
                      checked={selectedCode === channel.code}
                      onChange={() => {
                        setSelectedCode(channel.code);
                        setCredentials({});
                      }}
                      disabled={busy !== null}
                    />
                    <span>
                      <strong>{channel.displayName}</strong>
                      <small>{channel.supportsWebhook ? "دریافت خودکار سفارش‌ها" : "ثبت دستی سفارش‌ها"}</small>
                    </span>
                  </label>
                ))}
              </div>
            )}

            {selectedChannel && (
              <p className="ops-intro" id={`${ids}-permissions`}>{selectedChannel.permissionsNote}</p>
            )}

            {selectedChannel && (
              <form className="onboarding-form" onSubmit={connectSelectedChannel}>
                {credentialFields.length === 0 ? (
                  <p className="field-hint form-hint">این کانال به کلید دسترسی نیاز ندارد؛ اتصال دستی کافی است.</p>
                ) : (
                  credentialFields.map((field) => (
                    <div className="field" key={field}>
                      <label htmlFor={`${ids}-credential-${field}`}>
                        {fieldLabel(field)} <span className="field-required" aria-hidden="true">*</span>
                      </label>
                      <input
                        id={`${ids}-credential-${field}`}
                        type={
                          CREDENTIAL_LABELS[field]?.secret
                            ? "password"
                            : field === "siteUrl"
                              ? "url"
                              : "text"
                        }
                        inputMode={field === "siteUrl" ? "url" : undefined}
                        value={credentials[field] ?? ""}
                        onChange={(event) =>
                          setCredentials((current) => ({ ...current, [field]: event.target.value }))
                        }
                        disabled={busy !== null || isDemo}
                        required
                        aria-required="true"
                        aria-describedby={`${ids}-credential-${field}-hint`}
                        autoComplete="off"
                        dir="ltr"
                      />
                      <small id={`${ids}-credential-${field}-hint`} className="field-hint">
                        {fieldHint(field)}
                      </small>
                    </div>
                  ))
                )}
                <div className="ops-actions onboarding-actions">
                  <button type="submit" disabled={busy !== null || isDemo || !credentialsReady}>
                    {busy === "connect" ? "در حال اتصال…" : "اتصال کانال و ادامه"}
                  </button>
                  {hasUsableConnection && (
                    <button type="button" className="ops-secondary" onClick={() => setStep(2)}>
                      ادامه با اتصال فعلی
                    </button>
                  )}
                </div>
              </form>
            )}
          </div>
        )}

        {step === 2 && (
          <div className="onboarding-step-body">
            <h3 className="ops-subheading">کالای اصلی و موجودی اولیه</h3>
            <p className="ops-intro">
              هر کالا یک کد داخلی یکتا دارد؛ موجودی همین کالا مبنای ارسال به همهٔ کانال‌هاست.
            </p>
            {skusLoading ? (
              <p className="panel-empty" role="status">در حال دریافت کالاها…</p>
            ) : skus.length > 0 ? (
              <>
                <p className="onboarding-current">
                  {formatNumber(skus.length)} کالای اصلی ثبت شده است. می‌توانید کالای جدید هم اضافه کنید یا مستقیم ادامه دهید.
                </p>
                <ul className="onboarding-sku-list" aria-label="کالاهای اصلی ثبت‌شده">
                  {skus.slice(0, 5).map((sku) => (
                    <li key={sku.id}>
                      <strong>{sku.canonicalTitle}</strong>
                      <span>
                        کد <bdi>{sku.internalCode}</bdi> · موجودی {formatNumber(sku.quantityOnHand)}
                      </span>
                    </li>
                  ))}
                </ul>
              </>
            ) : (
              <p className="panel-empty">هنوز کالای اصلی تعریف نشده است.</p>
            )}
            <form className="onboarding-form onboarding-sku-form" onSubmit={createMasterSku}>
              <div className="field">
                <label htmlFor={`${ids}-sku-code`}>کد کالا <span className="field-required" aria-hidden="true">*</span></label>
                <input
                  id={`${ids}-sku-code`}
                  type="text"
                  value={skuForm.internalCode}
                  onChange={(event) => setSkuForm((current) => ({ ...current, internalCode: event.target.value }))}
                  disabled={busy !== null || isDemo}
                  required
                  aria-required="true"
                  maxLength={80}
                  placeholder="مثلاً TEA-01"
                  autoComplete="off"
                />
              </div>
              <div className="field">
                <label htmlFor={`${ids}-sku-title`}>نام کالا <span className="field-required" aria-hidden="true">*</span></label>
                <input
                  id={`${ids}-sku-title`}
                  type="text"
                  value={skuForm.canonicalTitle}
                  onChange={(event) => setSkuForm((current) => ({ ...current, canonicalTitle: event.target.value }))}
                  disabled={busy !== null || isDemo}
                  required
                  aria-required="true"
                  maxLength={300}
                  placeholder="مثلاً چای بهارنارنج"
                  autoComplete="off"
                />
              </div>
              <div className="field">
                <label htmlFor={`${ids}-sku-stock`}>موجودی اولیه <span className="field-required" aria-hidden="true">*</span></label>
                <input
                  id={`${ids}-sku-stock`}
                  type="number"
                  inputMode="numeric"
                  min="0"
                  step="1"
                  value={skuForm.initialStock}
                  onChange={(event) => setSkuForm((current) => ({ ...current, initialStock: event.target.value }))}
                  disabled={busy !== null || isDemo}
                  required
                  aria-required="true"
                />
              </div>
              <div className="field">
                <label htmlFor={`${ids}-sku-threshold`}>حد هشدار کمبود</label>
                <input
                  id={`${ids}-sku-threshold`}
                  type="number"
                  inputMode="numeric"
                  min="0"
                  step="1"
                  value={skuForm.lowStockThreshold}
                  onChange={(event) => setSkuForm((current) => ({ ...current, lowStockThreshold: event.target.value }))}
                  disabled={busy !== null || isDemo}
                />
              </div>
              <div className="ops-actions onboarding-actions">
                <button type="submit" disabled={busy !== null || isDemo}>
                  {busy === "sku" ? "در حال ثبت…" : "ثبت کالا و ادامه"}
                </button>
                {skus.length > 0 && (
                  <button type="button" className="ops-secondary" onClick={() => setStep(3)}>
                    ادامه با کالاهای موجود
                  </button>
                )}
              </div>
            </form>
          </div>
        )}

        {step === 3 && (
          <div className="onboarding-step-body">
            <h3 className="ops-subheading">دریافت آگهی‌ها از کانال</h3>
            <p className="ops-intro">
              آگهی‌های محصولات کانال وارد همگام می‌شوند. آگهی‌های بدون تطبیق در بخش «نیازمند رسیدگی» نمایش داده می‌شوند.
            </p>
            {!hasUsableConnection && (
              <p className="onboarding-current onboarding-warning">ابتدا در مرحلهٔ ۱ یک کانال را وصل کنید.</p>
            )}
            <div className="ops-actions">
              <button type="button" onClick={() => void importListings()} disabled={busy !== null || isDemo || !hasUsableConnection}>
                {busy === "listings" ? "در حال دریافت…" : "دریافت آگهی‌ها"}
              </button>
              {listingResult && (
                <button type="button" className="ops-secondary" onClick={() => setStep(4)}>
                  ادامه به دریافت سفارش‌ها
                </button>
              )}
            </div>
            {listingResult && (
              <div className="onboarding-result" role="status">
                <p>
                  {formatNumber(listingResult.imported)} آگهی جدید · {formatNumber(listingResult.updated)} به‌روزرسانی
                  {listingResult.skipped > 0 && <> · {formatNumber(listingResult.skipped)} نادیده‌گرفته‌شده</>}
                </p>
                <a href="#fix-today">بررسی آگهی‌های نیازمند تطبیق</a>
              </div>
            )}
          </div>
        )}

        {step === 4 && (
          <div className="onboarding-step-body">
            <h3 className="ops-subheading">دریافت سفارش‌های اخیر</h3>
            <p className="ops-intro">
              سفارش‌های کانال فقط یک‌بار ثبت می‌شوند؛ اجرای دوبارهٔ دریافت، سفارش تکراری نمی‌سازد و موجودی را دوباره کم نمی‌کند.
            </p>
            {!hasUsableConnection && (
              <p className="onboarding-current onboarding-warning">ابتدا در مرحلهٔ ۱ یک کانال را وصل کنید.</p>
            )}
            <div className="ops-actions">
              <button type="button" onClick={() => void importOrders()} disabled={busy !== null || isDemo || !hasUsableConnection}>
                {busy === "orders" ? "در حال دریافت…" : "دریافت سفارش‌ها"}
              </button>
              <button type="button" className="ops-secondary" onClick={() => setStep(5)}>
                پایان راه‌اندازی
              </button>
            </div>
            {orderResult && (
              <div className="onboarding-result" role="status">
                <p>
                  {formatNumber(orderResult.pulled)} سفارش بررسی شد · {formatNumber(orderResult.created)} جدید · {formatNumber(orderResult.duplicate)} تکراری
                </p>
                {orderResult.outOfStockSkuIds.length > 0 && (
                  <p className="onboarding-warning">
                    {formatNumber(orderResult.outOfStockSkuIds.length)} کالا پس از ثبت سفارش کمبود موجودی دارد؛ برای تأمین به بخش عملیات بروید.
                  </p>
                )}
                <a href="#orders">مشاهدهٔ سفارش‌ها</a>
              </div>
            )}
          </div>
        )}

        {step === 5 && (
          <div className="onboarding-step-body">
            <h3 className="ops-subheading">راه‌اندازی کامل شد؛ حالا چه کاری انجام دهیم؟</h3>
            <p className="ops-intro">
              هر زمان می‌توانید وضعیت همگام‌سازی را ببینید، خطاهای ناموفق را دوباره تلاش کنید یا آگهی‌های نیازمند تطبیق را بررسی کنید.
            </p>
            <div className="onboarding-next-grid">
              <a href="#orders"><strong>مرکز سفارش‌ها</strong><span>وضعیت آماده‌سازی و ارسال سفارش‌ها</span></a>
              <a href="#sync-health"><strong>سلامت همگام‌سازی</strong><span>نرخ موفقیت، خطاها و تلاش دوباره</span></a>
              <a href="#fix-today"><strong>نیازمند رسیدگی</strong><span>تطبیق آگهی‌ها و رفع اختلاف موجودی</span></a>
            </div>
          </div>
        )}
      </div>

      {notice && (
        <p
          className={`form-message form-message-${notice.tone === "error" ? "error" : "ok"}`}
          role={notice.tone === "error" ? "alert" : "status"}
        >
          {notice.text}
        </p>
      )}
    </section>
  );
}
