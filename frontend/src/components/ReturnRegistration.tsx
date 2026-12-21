"use client";

import { useEffect, useId, useState, type FormEvent } from "react";
import type { ApiClient } from "@/lib/apiClient";
import { formatNumber } from "@/lib/format";
import type { OrderHubRow, ReturnableOrderItem } from "@/lib/types";

interface ReturnRegistrationProps {
  client: ApiClient;
  orders: OrderHubRow[];
  isDemo: boolean;
  onCreated: () => void;
}

export function ReturnRegistration({ client, orders, isDemo, onCreated }: ReturnRegistrationProps) {
  const formId = useId();
  const shippedOrders = orders.filter((order) => order.status === "shipped");
  const [orderId, setOrderId] = useState("");
  const [items, setItems] = useState<ReturnableOrderItem[]>([]);
  const [itemsLoading, setItemsLoading] = useState(false);
  const [itemId, setItemId] = useState("");
  const [quantity, setQuantity] = useState(1);
  const [reason, setReason] = useState("");
  const [message, setMessage] = useState<{ tone: "ok" | "error"; text: string } | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const selectedItem = items.find((item) => item.id === itemId);
  const maxQuantity = selectedItem?.quantity ?? 1;
  const quantityValid = Number.isInteger(quantity) && quantity >= 1 && quantity <= maxQuantity;

  useEffect(() => {
    if (!orderId || isDemo) {
      setItems([]);
      setItemId("");
      return;
    }
    let cancelled = false;
    setItemsLoading(true);
    setItems([]);
    setItemId("");
    setQuantity(1);
    setMessage(null);
    client.getReturnableOrderItems(orderId).then((nextItems) => {
      if (cancelled) return;
      setItems(nextItems);
      setItemId(nextItems[0]?.id ?? "");
      setItemsLoading(false);
    }).catch(() => {
      if (cancelled) return;
      setItemsLoading(false);
      setItems([]);
      setMessage({ tone: "error", text: "بارگذاری اقلام سفارش انجام نشد. دوباره تلاش کنید." });
    });
    return () => {
      cancelled = true;
    };
  }, [client, isDemo, orderId]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!orderId || !itemId || isDemo) return;
    if (!quantityValid) {
      setMessage({ tone: "error", text: `تعداد باید بین ۱ و ${formatNumber(maxQuantity)} باشد.` });
      return;
    }
    setSubmitting(true);
    setMessage(null);
    try {
      await client.createReturn({ orderId, orderItemId: itemId, quantity, reason });
      setReason("");
      setMessage({ tone: "ok", text: "مرجوعی ثبت و موجودی کالا به‌روزرسانی شد." });
      onCreated();
    } catch {
      setMessage({ tone: "error", text: "ثبت مرجوعی انجام نشد. وضعیت سفارش و تعداد کالا را بررسی کنید." });
    } finally {
      setSubmitting(false);
    }
  }

  const submitHint = isDemo
    ? "ثبت مرجوعی در حالت نمایشی در دسترس نیست."
    : !orderId
      ? "ابتدا سفارش ارسال‌شده را انتخاب کنید."
      : itemsLoading
        ? "در حال دریافت اقلام سفارش…"
        : !itemId
          ? "کالای مرجوعی را انتخاب کنید."
          : !quantityValid
            ? `تعداد باید بین ۱ و ${formatNumber(maxQuantity)} باشد.`
            : "";

  return (
    <section className="return-registration" aria-label="ثبت مرجوعی">
      <div className="section-heading">
        <div><p className="eyebrow">مرجوعی</p><h2>ثبت مرجوعی کالا</h2></div>
      </div>
      {shippedOrders.length === 0 ? <p className="channel-connections-empty">سفارش ارسال‌شده‌ای برای ثبت مرجوعی وجود ندارد.</p> : (
        <form onSubmit={submit} className="return-form">
          <div className="field">
            <label htmlFor={`${formId}-order`}>سفارش <span className="field-required" aria-hidden="true">*</span></label>
            <select
              id={`${formId}-order`}
              value={orderId}
              onChange={(event) => setOrderId(event.target.value)}
              disabled={isDemo}
              required
              aria-required="true"
            >
              <option value="">انتخاب سفارش ارسال‌شده</option>
              {shippedOrders.map((order) => <option key={order.id} value={order.id}>{order.externalOrderId} — {order.customerName ?? "بدون نام"}</option>)}
            </select>
            <small className="field-hint">فقط سفارش‌های ارسال‌شده قابل مرجوعی هستند.</small>
          </div>
          <div className="field">
            <label htmlFor={`${formId}-item`}>کالا <span className="field-required" aria-hidden="true">*</span></label>
            <select
              id={`${formId}-item`}
              value={itemId}
              onChange={(event) => {
                setItemId(event.target.value);
                setQuantity(1);
              }}
              disabled={!orderId || itemsLoading || isDemo}
              required
              aria-required="true"
            >
              <option value="">{itemsLoading ? "در حال دریافت اقلام…" : "انتخاب کالا"}</option>
              {items.map((item) => (
                <option key={item.id} value={item.id}>{item.canonicalTitle} ({formatNumber(item.quantity)} عدد)</option>
              ))}
            </select>
            {orderId && !itemsLoading && !isDemo && items.length === 0 && (
              <small className="field-hint">برای این سفارش قلم قابل مرجوعی پیدا نشد.</small>
            )}
          </div>
          <div className="field">
            <label htmlFor={`${formId}-qty`}>تعداد <span className="field-required" aria-hidden="true">*</span></label>
            <input
              id={`${formId}-qty`}
              type="number"
              inputMode="numeric"
              min="1"
              max={maxQuantity}
              step="1"
              value={quantity}
              onChange={(event) => setQuantity(Number(event.target.value))}
              disabled={!itemId || isDemo}
              required
              aria-required="true"
              aria-invalid={!quantityValid}
            />
            {selectedItem && <small className="field-hint">حداکثر {formatNumber(maxQuantity)} عدد قابل مرجوعی است.</small>}
          </div>
          <div className="field">
            <label htmlFor={`${formId}-reason`}>دلیل مرجوعی</label>
            <input
              id={`${formId}-reason`}
              type="text"
              value={reason}
              onChange={(event) => setReason(event.target.value)}
              maxLength={200}
              disabled={isDemo}
              placeholder="اختیاری"
              aria-describedby={`${formId}-reason-hint`}
            />
            <small id={`${formId}-reason-hint`} className="field-hint">مثلاً سایز نامناسب، آسیب‌دیدگی بسته یا کالای ناقص (حداکثر ۲۰۰ نویسه).</small>
          </div>
          <button type="submit" disabled={!itemId || !quantityValid || submitting || isDemo}>
            {submitting ? "در حال ثبت…" : "ثبت مرجوعی و بازگردانی موجودی"}
          </button>
          {submitHint && <p className="field-hint form-hint">{submitHint}</p>}
        </form>
      )}
      {message && <p className={`form-message form-message-${message.tone}`} role="status">{message.text}</p>}
    </section>
  );
}
