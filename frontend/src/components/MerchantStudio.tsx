"use client";

import Link from "next/link";
import { useState } from "react";
import { channels, locations, products, reconcile, scenarios, simulateStudio, type Scenario } from "@/lib/studio";
import { ThemeControl } from "./ThemeControl";

const number = new Intl.NumberFormat("fa-IR");
const money = (value: number) => `${number.format(value)} تومان`;
const steps = [
  ["bundles", "ظرفیت بسته"], ["rules", "قواعد ارسال"], ["routing", "تخصیص انبار"],
  ["picking", "برداشت گروهی"], ["payouts", "تطبیق تسویه"]
] as const;

function PickList({ picks }: { picks: ReturnType<typeof simulateStudio>["picks"] }) {
  const [picked, setPicked] = useState<string[]>([]);
  return <>
    <p role="status">{number.format(picked.length)} از {number.format(picks.length)} ردیف برداشت شد.</p>
    <ul className="studio-picks">
      {picks.map(({ id, location, sku, quantity }) => (
        <li key={id}><label>
          <input type="checkbox" checked={picked.includes(id)} onChange={(event) => {
            const checked = event.target.checked;
            setPicked((previous) => checked ? [...previous, id] : previous.filter((entry) => entry !== id));
          }} />
          <span>{locations[location]} · <bdi>{products[sku].bin}</bdi> · {products[sku].name}</span>
          <strong>{number.format(quantity)} عدد</strong>
        </label></li>
      ))}
    </ul>
  </>;
}

export function MerchantStudio() {
  const [scenario, setScenario] = useState<Scenario>("regular");
  const [expedited, setExpedited] = useState(false);
  const [channel, setChannel] = useState<keyof typeof channels>("basalam");
  const [revision, setRevision] = useState(0);
  const plan = simulateStudio(scenario, expedited);
  const payout = reconcile(channel);
  const allocated = plan.routes.filter((order) => order.location).length;

  function reset() {
    setScenario("regular");
    setExpedited(false);
    setChannel("basalam");
    setRevision((value) => value + 1);
  }

  return (
    <main className="studio" id="main-content" tabIndex={-1}>
      <header className="studio-top">
        <Link href="/">بازگشت به داشبورد</Link><ThemeControl />
      </header>
      <section className="studio-hero" aria-labelledby="studio-title">
        <span className="demo-badge">آزمایشگاه · داده کاملاً ساختگی</span>
        <h1 id="studio-title">اگر امشب فروش دو برابر شود چه؟</h1>
        <p>در فروشگاه خیالی «نارنج»، از ظرفیت بسته‌های هدیه تا تسویهٔ فروش را تمرین کنید. هیچ سفارشی ارسال نمی‌شود و دادهٔ واقعی تغییر نمی‌کند.</p>
        <div className="studio-controls">
          <label>سناریوی فروش
            <select value={scenario} onChange={(event) => setScenario(event.target.value as Scenario)}>
              {Object.entries(scenarios).map(([id, item]) => <option key={id} value={id}>{item.name}</option>)}
            </select>
          </label>
          <button type="button" onClick={reset}>بازنشانی آزمایش</button>
        </div>
        <p>{scenarios[scenario].detail}</p>
        <dl className="studio-metrics" aria-live="polite">
          <div><dt>سفارش در صف</dt><dd>{number.format(plan.routes.length)}</dd></div>
          <div><dt>تخصیص‌یافته</dt><dd>{number.format(allocated)}</dd></div>
          <div><dt>بدون موجودی کافی در یک انبار</dt><dd>{number.format(plan.routes.length - allocated)}</dd></div>
        </dl>
      </section>
      <nav className="studio-jump" aria-label="مراحل آزمایشگاه">
        {steps.map(([id, name], index) => <a href={`#${id}`} key={id}><span aria-hidden="true">{number.format(index + 1)} · </span>{name}</a>)}
      </nav>
      <div className="studio-grid">
        <section className="studio-panel" id="bundles" aria-labelledby="bundles-title">
          <h2 id="bundles-title">ظرفیت بستهٔ هدیه</h2>
          <p>هر بستهٔ «عصر نارنجی» شامل {Object.values(products).map(({ name, perBundle }) => `${number.format(perBundle)} ${name}`).join("، ")} است. کمیاب‌ترین جزء ظرفیت هر انبار را تعیین می‌کند.</p>
          <dl className="studio-readings">{plan.inventory.map(({ location, before, after }) => (
            <div key={location}><dt>{locations[location]}</dt><dd>{number.format(before)} پیش از تخصیص / {number.format(after)} پس از تخصیص</dd></div>
          ))}</dl>
        </section>
        <section className="studio-panel" id="rules" aria-labelledby="rules-title">
          <h2 id="rules-title">پیش‌نمایش قواعد ارسال</h2>
          <p>اگر کانال اینستاگرام و مقصد تهران باشد، سفارش زودتر برای تخصیص بررسی می‌شود و در صورت تأمین، برچسب پیک اولویت‌دار می‌گیرد.</p>
          <label className="studio-toggle"><input type="checkbox" checked={expedited} onChange={(event) => setExpedited(event.target.checked)} /> فعال‌سازی قاعده</label>
          <p role="status">{number.format(plan.routes.filter((order) => order.expedited).length)} سفارش مشمول قاعده است.</p>
        </section>
        <section className="studio-panel studio-wide" id="routing" aria-labelledby="routing-title">
          <h2 id="routing-title">تخصیص سفارش به انبار</h2>
          <p>اول انبار شهر مقصد امتحان می‌شود، سپس انبار جایگزین. سفارش بین دو انبار تقسیم نمی‌شود.</p>
          <div className="studio-table" tabIndex={0} role="region" aria-label="نتیجهٔ تخصیص سفارش‌ها">
            <table>
              <thead><tr>{["سفارش", "کانال", "مقصد", "بسته", "نتیجه", "روش ارسال"].map((heading) => <th scope="col" key={heading}>{heading}</th>)}</tr></thead>
              <tbody>{plan.routes.map((order) => <tr key={order.id}>
                <th scope="row"><bdi>{order.id}</bdi></th><td>{channels[order.channel]}</td><td>{order.destination === "tehran" ? "تهران" : "کرج"}</td>
                <td>{number.format(order.bundles)}{order.extraTea > 0 && ` + ${number.format(order.extraTea)} چای`}</td>
                <td>{order.location ? locations[order.location] : <span className="studio-warning">در انتظار موجودی</span>}</td><td>{order.courier ?? "—"}</td>
              </tr>)}</tbody>
            </table>
          </div>
        </section>
        <section className="studio-panel" id="picking" aria-labelledby="picking-title">
          <h2 id="picking-title">فهرست برداشت گروهی</h2>
          <p>اقلام سفارش‌های تخصیص‌یافته به تفکیک انبار و قفسه جمع می‌شوند. تغییر برنامه، تیک‌ها را پاک می‌کند.</p>
          <PickList key={`${scenario}-${expedited}-${revision}`} picks={plan.picks} />
        </section>
        <section className="studio-panel" id="payouts" aria-labelledby="payouts-title">
          <h2 id="payouts-title">تطبیق تسویهٔ کانال</h2>
          <p>تسویهٔ دورهٔ قبلی فروش؛ مستقل از سفارش‌های امروز.</p>
          <label className="studio-controls">کانال تسویه
            <select value={channel} onChange={(event) => setChannel(event.target.value as keyof typeof channels)}>
              {Object.entries(channels).map(([id, name]) => <option key={id} value={id}>{name}</option>)}
            </select>
          </label>
          <dl className="studio-readings">
            <div><dt>شناسهٔ تسویه</dt><dd><bdi>{payout.id}</bdi></dd></div>
            <div><dt>فروش ناخالص</dt><dd>{money(payout.gross)}</dd></div>
            <div><dt>کارمزد / مرجوعی</dt><dd>{money(payout.fees)} / {money(payout.refunds)}</dd></div>
            <div><dt>مبلغ مورد انتظار</dt><dd>{money(payout.expected)}</dd></div>
            <div><dt>واریزی ثبت‌شده</dt><dd>{payout.received === null ? "هنوز ثبت نشده" : money(payout.received)}</dd></div>
          </dl>
          <p className={payout.status === "mismatch" ? "studio-warning" : undefined} role="status">{payout.difference === null ? "منتظر واریز" : payout.difference === 0 ? "تسویه مطابق است" : `مغایرت: ${money(Math.abs(payout.difference))} ${payout.difference < 0 ? "کسری" : "اضافه‌واریز"}`}</p>
        </section>
      </div>
    </main>
  );
}
