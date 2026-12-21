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
          <th>شناسه سفارش</th>
          <th>کانال</th>
          <th>مشتری</th>
          <th>وضعیت</th>
          <th>مبلغ</th>
          <th>تاریخ ثبت</th>
        </tr>
      </thead>
      <tbody>
        {orders.map((order) => (
          <tr key={order.id} data-testid="order-row">
            <td className="order-id">{order.externalOrderId}</td>
            <td><span className="channel-name">{order.channelDisplayName}</span></td>
            <td>{order.customerName ?? "—"}</td>
            <td>
              <span className={`status-badge status-${order.status}`}>
                {orderStatusLabel(order.status)}
              </span>
            </td>
            <td className="amount">{order.totalAmount != null ? formatToman(order.totalAmount) : "—"}</td>
            <td><time dateTime={order.placedAt}>{formatDate(order.placedAt)}</time></td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
