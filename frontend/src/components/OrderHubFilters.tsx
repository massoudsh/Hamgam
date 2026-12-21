"use client";

import { CHANNEL_OPTIONS, ORDER_STATUS_OPTIONS } from "@/lib/labels";
import type { OrderHubFilters as Filters } from "@/lib/types";

interface OrderHubFiltersProps {
  value: Filters;
  onChange: (next: Filters) => void;
}

export function OrderHubFilters({ value, onChange }: OrderHubFiltersProps) {
  return (
    <div className="order-hub-filters" role="group" aria-label="فیلترهای سفارش">
      <label className="filter-field">
        کانال
        <select
          aria-label="فیلتر کانال"
          value={value.channel ?? ""}
          onChange={(e) => onChange({ ...value, channel: e.target.value || undefined })}
        >
          {CHANNEL_OPTIONS.map((c) => (
            <option key={c.value} value={c.value}>
              {c.label}
            </option>
          ))}
        </select>
      </label>

      <label className="filter-field">
        وضعیت
        <select
          aria-label="فیلتر وضعیت"
          value={value.status ?? ""}
          onChange={(e) => onChange({ ...value, status: e.target.value || undefined })}
        >
          {ORDER_STATUS_OPTIONS.map((s) => (
            <option key={s.value} value={s.value}>
              {s.label}
            </option>
          ))}
        </select>
      </label>

      <label className="filter-field">
        از تاریخ
        <input
          aria-label="فیلتر از تاریخ"
          type="date"
          value={value.from?.slice(0, 10) ?? ""}
          onChange={(e) => onChange({ ...value, from: e.target.value || undefined })}
        />
      </label>

      <label className="filter-field">
        تا تاریخ
        <input
          aria-label="فیلتر تا تاریخ"
          type="date"
          value={value.to?.slice(0, 10) ?? ""}
          onChange={(e) => onChange({ ...value, to: e.target.value || undefined })}
        />
      </label>
      <button className="reset-filters" type="button" onClick={() => onChange({})}>پاک کردن فیلترها</button>
    </div>
  );
}
