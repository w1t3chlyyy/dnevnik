import "./globals.css";
import "./diary.css";
import Script from "next/script";
import BottomNav from "@/components/BottomNav";
import TelegramInit from "@/components/TelegramInit";

export const metadata = { title: "Larpix", icons: { icon: "/larpix.svg" }, openGraph: { title: "Larpix", images: ["https://larpixbot.vercel.app/start.jpg"] } };
export const viewport = { width: "device-width", initialScale: 1, viewportFit: "cover" };

export default function RootLayout({ children }) {
  return (
    <html lang="ru">
      <body className="max-w-md mx-auto min-h-screen pb-40">
        <Script src="https://telegram.org/js/telegram-web-app.js" strategy="beforeInteractive" />
        <TelegramInit />
        <main className="px-4 pt-5">{children}</main>
        <BottomNav />
      </body>
    </html>
  );
}
