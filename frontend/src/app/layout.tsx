import type { Metadata, Viewport } from "next";
import "@fontsource-variable/vazirmatn";
import "./globals.css";
import "./theme.css";

const siteDescription =
  "همگام، هاب واحد موجودی و سفارش برای فروشندگان چندکاناله؛ سفارش‌های باسلام، ووکامرس و اینستاگرام، موجودی بحرانی و اختلاف کانال‌ها را یک‌جا مدیریت کنید.";

export const metadata: Metadata = {
  applicationName: "همگام",
  title: {
    default: "همگام | داشبورد فروش و موجودی فروشندگان چندکاناله",
    template: "%s | همگام"
  },
  description: siteDescription,
  keywords: ["همگام", "داشبورد فروشنده", "مدیریت موجودی", "فروش چندکاناله", "باسلام", "ووکامرس", "اینستاگرام"],
  openGraph: {
    type: "website",
    locale: "fa_IR",
    siteName: "همگام",
    title: "همگام | داشبورد فروش و موجودی فروشندگان چندکاناله",
    description: siteDescription
  },
  twitter: {
    card: "summary",
    title: "همگام | داشبورد فروش و موجودی فروشندگان چندکاناله",
    description: siteDescription
  },
  robots: { index: true, follow: true }
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#eef2f9" },
    { media: "(prefers-color-scheme: dark)", color: "#101829" }
  ]
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="fa" dir="rtl">
      <body><a className="skip-link" href="#main-content">رفتن به محتوای اصلی</a>{children}</body>
    </html>
  );
}
