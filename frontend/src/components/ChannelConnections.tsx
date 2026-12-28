import type { ChannelConnection } from "@/lib/types";
import { connectionStatusLabel, syncErrorCopy } from "@/lib/syncErrors";

interface ChannelConnectionsProps {
  connections: ChannelConnection[];
}

export function ChannelConnections({ connections }: ChannelConnectionsProps) {
  return (
    <section className="channel-connections" id="channels" aria-label="کانال‌های فروش">
      <div className="section-heading">
        <div>
          <p className="eyebrow">کانال‌های فروش</p>
          <h2>وضعیت اتصال کانال‌ها</h2>
        </div>
        <span className="result-count">{connections.length.toLocaleString("fa-IR")} اتصال</span>
      </div>
      {connections.length === 0 ? (
        <p className="channel-connections-empty">هنوز کانالی متصل نشده است.</p>
      ) : (
        <ul className="channel-connection-list">
          {connections.map((connection) => {
            const copy = syncErrorCopy(connection.lastError);
            const disconnected = Boolean(connection.disconnectedAt) || connection.status === "disconnected";
            return (
              <li key={connection.id}>
                <div>
                  <strong>{connection.displayName}</strong>
                  <span>
                    {disconnected
                      ? "این کانال قطع شده است؛ برای همگام‌سازی دوباره آن را وصل کنید."
                      : connection.lastError
                        ? `${copy.title} — ${copy.guidance}`
                        : "اتصال فعال و آمادهٔ همگام‌سازی"}
                  </span>
                </div>
                <b className={`connection-status connection-status-${disconnected ? "disconnected" : connection.status}`}>
                  {connectionStatusLabel(connection.status, connection.disconnectedAt)}
                </b>
              </li>
            );
          })}
        </ul>
      )}
      <p className="channel-connections-hint">
        برای مدیریت خطاها و تلاش دوباره به <a href="#sync-health">سلامت همگام‌سازی</a> بروید.
      </p>
    </section>
  );
}
