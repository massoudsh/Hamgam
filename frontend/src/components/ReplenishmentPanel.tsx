"use client";

import { useId, useState } from "react";
import type { ApiClient } from "@/lib/apiClient";
import { formatNumber, formatShortDate } from "@/lib/format";
import { PURCHASE_ORDER_STATUS_LABELS } from "@/lib/labels";
import type { PurchaseOrder, ReplenishmentSuggestion } from "@/lib/types";

interface ReplenishmentPanelProps {
  client: ApiClient;
  suggestions: ReplenishmentSuggestion[];
  purchaseOrders: PurchaseOrder[];
  isDemo: boolean;
  onRefresh: () => void;
}

export function ReplenishmentPanel({ client, suggestions, purchaseOrders, isDemo, onRefresh }: ReplenishmentPanelProps) {
  const formId = useId();
  const [selectedSku, setSelectedSku] = useState("");
  const [quantity, setQuantity] = useState("");
  const [supplier, setSupplier] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ tone: "ok" | "error"; text: string } | null>(null);
  const [receiveQty, setReceiveQty] = useState<Record<string, string>>({});

  const selected = suggestions.find((item) => item.skuId === selectedSku);
  const qtyNumber = Number(quantity);
  const qtyValid = quantity.trim() !== "" && Number.isInteger(qtyNumber) && qtyNumber > 0;
  const orderDisabled = busy || isDemo || !selected;
  const orderHint = isDemo
    ? "ثبت سفارش خرید در حالت نمایشی در دسترس نیست."
    : !selected
      ? "ابتدا کالا را انتخاب کنید."
      : !qtyValid
        ? "تعداد باید عدد صحیح بزرگ‌تر از صفر باشد."
        : `سفارش خرید برای ${formatNumber(qtyNumber)} عدد ${selected.canonicalTitle} ثبت می‌شود.`;

  async function submitOrder(event: React.FormEvent) {
    event.preventDefault();
    if (isDemo) {
      setMessage({ tone: "error", text: "در حالت نمایشی امکان ساخت سفارش خرید نیست." });
      return;
    }
    if (!selected || !qtyValid) {
      setMessage({ tone: "error", text: "کالا و مقدار معتبر را انتخاب کنید." });
      return;
    }
    setBusy(true);
    setMessage(null);
    try {
      await client.createPurchaseOrder({
        supplierName: supplier.trim() || undefined,
        items: [{ skuId: selected.skuId, quantity: qtyNumber }]
      });
      setMessage({ tone: "ok", text: "سفارش خرید ثبت شد." });
      setSelectedSku("");
      setQuantity("");
      setSupplier("");
      onRefresh();
    } catch {
      setMessage({ tone: "error", text: "ثبت سفارش خرید ناموفق بود. دوباره تلاش کنید." });
    } finally {
      setBusy(false);
    }
  }

  async function receive(order: PurchaseOrder, itemId: string, remaining: number, title: string) {
    const raw = receiveQty[itemId] ?? "";
    const requested = raw.trim() === "" ? remaining : Number(raw);
    if (!Number.isInteger(requested) || requested <= 0) {
      setMessage({ tone: "error", text: "مقدار تحویل باید عددی مثبت باشد." });
      return;
    }
    if (requested > remaining) {
      setMessage({ tone: "error", text: `بیشتر از مقدار باقی‌مانده (${formatNumber(remaining)}) نمی‌توانید ثبت کنید.` });
      return;
    }
    setBusy(true);
    setMessage(null);
    try {
      await client.receivePurchaseOrderItem(order.id, itemId, requested);
      setReceiveQty((prev) => ({ ...prev, [itemId]: "" }));
      setMessage({ tone: "ok", text: `ورود ${formatNumber(requested)} عدد ${title} ثبت و موجودی به‌روزرسانی شد.` });
      onRefresh();
    } catch {
      setMessage({ tone: "error", text: "ثبت ورود کالا ناموفق بود." });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="ops-panel">
      <p className="ops-intro">
        پیشنهاد تأمین بر پایهٔ فروش ۳۰ روز گذشته و موجودی راه است؛ مقدار در راه از پیشنهاد کسر می‌شود.
      </p>
      {suggestions.length === 0 ? (
        <p className="panel-empty">فعلاً نیازی به تأمین وجود ندارد.</p>
      ) : (
        <div className="ops-table-wrap">
          <table className="ops-table" aria-label="پیشنهادهای تأمین">
            <thead>
              <tr><th>کالا</th><th>موجودی</th><th>فروش ۳۰ روز</th><th>پوشش</th><th>در راه</th><th>پیشنهاد</th></tr>
            </thead>
            <tbody>
              {suggestions.map((item) => (
                <tr key={item.skuId}>
                  <td><strong>{item.canonicalTitle}</strong><small>{item.internalCode}</small></td>
                  <td>{formatNumber(item.quantityOnHand)}</td>
                  <td>{formatNumber(item.unitsSold)}</td>
                  <td className={item.daysOfCover !== null && item.daysOfCover <= 7 ? "ops-danger" : ""}>
                    {item.daysOfCover === null ? "—" : `${formatNumber(item.daysOfCover)} روز`}
                  </td>
                  <td>{formatNumber(item.onOrder)}</td>
                  <td><b>{formatNumber(item.suggestedQty)}</b></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <form className="ops-form" onSubmit={submitOrder} aria-describedby={`${formId}-hint`}>
        <div className="field">
          <label htmlFor={`${formId}-sku`}>کالا <span className="field-required" aria-hidden="true">*</span></label>
          <select
            id={`${formId}-sku`}
            value={selectedSku}
            required
            aria-required="true"
            onChange={(event) => {
              setSelectedSku(event.target.value);
              const match = suggestions.find((item) => item.skuId === event.target.value);
              setQuantity(match ? String(match.suggestedQty) : "");
            }}
          >
            <option value="">انتخاب کالا</option>
            {suggestions.map((item) => (
              <option key={item.skuId} value={item.skuId}>{item.canonicalTitle}</option>
            ))}
          </select>
        </div>
        <div className="field">
          <label htmlFor={`${formId}-qty`}>تعداد <span className="field-required" aria-hidden="true">*</span></label>
          <input
            id={`${formId}-qty`}
            type="number"
            inputMode="numeric"
            min="1"
            step="1"
            required
            aria-required="true"
            aria-invalid={quantity !== "" && !qtyValid}
            value={quantity}
            onChange={(event) => setQuantity(event.target.value)}
          />
          {quantity !== "" && !qtyValid && <small className="field-error">تعداد باید عدد صحیح بزرگ‌تر از صفر باشد.</small>}
        </div>
        <div className="field">
          <label htmlFor={`${formId}-supplier`}>تأمین‌کننده</label>
          <input
            id={`${formId}-supplier`}
            type="text"
            value={supplier}
            maxLength={120}
            onChange={(event) => setSupplier(event.target.value)}
            placeholder="اختیاری"
            aria-describedby={`${formId}-supplier-hint`}
          />
          <small id={`${formId}-supplier-hint`} className="field-hint">اگر خالی بماند، «بدون تأمین‌کننده» ثبت می‌شود.</small>
        </div>
        <button type="submit" disabled={orderDisabled} aria-describedby={`${formId}-hint`}>ثبت سفارش خرید</button>
        <small id={`${formId}-hint`} className="field-hint ops-form-hint">{orderHint}</small>
      </form>

      <h3 className="ops-subheading">سفارش‌های خرید</h3>
      {purchaseOrders.length === 0 ? (
        <p className="panel-empty">سفارش خریدی ثبت نشده است.</p>
      ) : (
        <ul className="ops-order-list">
          {purchaseOrders.map((order) => (
            <li key={order.id}>
              <div className="ops-order-head">
                <strong>{order.supplierName ?? "بدون تأمین‌کننده"}</strong>
                <span className={`status-badge ops-status-${order.status}`}>{PURCHASE_ORDER_STATUS_LABELS[order.status] ?? order.status}</span>
                <time dateTime={order.createdAt}>{formatShortDate(order.createdAt)}</time>
              </div>
              {order.expectedAt && (
                <p className="ops-muted">تاریخ تحویل مورد انتظار: <time dateTime={order.expectedAt}>{formatShortDate(order.expectedAt)}</time></p>
              )}
              <ul className="ops-order-items">
                {order.items.map((item) => {
                  const remaining = item.quantityOrdered - item.quantityReceived;
                  const receiveLabel = `مقدار ورود ${item.canonicalTitle}`;
                  return (
                    <li key={item.id}>
                      <span>{item.canonicalTitle} · {formatNumber(item.quantityReceived)}/{formatNumber(item.quantityOrdered)}</span>
                      {remaining > 0 && order.status !== "cancelled" && (
                        <span className="ops-receive">
                          <input
                            type="number"
                            inputMode="numeric"
                            min="1"
                            max={remaining}
                            step="1"
                            placeholder={String(remaining)}
                            aria-label={receiveLabel}
                            value={receiveQty[item.id] ?? ""}
                            onChange={(event) => setReceiveQty((prev) => ({ ...prev, [item.id]: event.target.value }))}
                          />
                          <button type="button" disabled={busy || isDemo} onClick={() => receive(order, item.id, remaining, item.canonicalTitle)}>ثبت ورود</button>
                        </span>
                      )}
                    </li>
                  );
                })}
              </ul>
            </li>
          ))}
        </ul>
      )}
      {message && <p className={`form-message form-message-${message.tone}`} role="status">{message.text}</p>}
    </div>
  );
}
