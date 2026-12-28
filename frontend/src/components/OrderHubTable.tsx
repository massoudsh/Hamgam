import { formatDate, formatToman } from "@/lib/format";
import { orderStatusLabel } from "@/lib/labels";
import type { OrderHubRow } from "@/lib/types";

interface OrderHubTableProps {
  orders: OrderHubRow[];
}

export function OrderHubTable({ orders }: OrderHubTableProps) {
  if (orders.length === 0) {
    return <p className="order-hub-empty">سفارشی با این فیلترها یافت نشد.</p>;
  }

  return (
    <table className="order-hub-table" aria-label="جدول سفارش‌ها">
      <thead>
        <tr>
          <th scope="col">شناسه سفارش</th>
          <th scope="col">کانال</th>
          <th scope="col">مشتری</th>
          <th scope="col">وضعیت</th>
          <th scope="col">مبلغ</th>
          <th scope="col">تاریخ ثبت</th>
        </tr>
      </thead>
      <tbody>
        {orders.map((order) => (
          <tr key={order.id} data-testid="order-row">
            <td className="order-id" data-label="شناسه سفارش">{order.externalOrderId}</td>
            <td data-label="کانال"><span className="channel-name">{order.channelDisplayName}</span></td>
            <td data-label="مشتری">{order.customerName ?? "—"}</td>
            <td data-label="وضعیت">
              <span className={`status-badge status-${order.status}`}>
                {orderStatusLabel(order.status)}
              </span>
            </td>
            <td className="amount" data-label="مبلغ">{order.totalAmount != null ? formatToman(order.totalAmount) : "—"}</td>
            <td data-label="تاریخ ثبت"><time dateTime={order.placedAt}>{formatDate(order.placedAt)}</time></td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
