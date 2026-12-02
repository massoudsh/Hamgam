import type { Metadata } from "next";
import { MerchantStudio } from "@/components/MerchantStudio";
import "./studio.css";

export const metadata: Metadata = {
  title: "آزمایشگاه فروش | همگام",
  description: "شبیه‌ساز فروش چندکاناله با داده‌های ساختگی"
};

export default function StudioPage() {
  return <MerchantStudio />;
}
