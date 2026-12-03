import type { Metadata } from "next";
import SmoothScroll from "@/components/SmoothScroll";
import "./globals.css";

export const metadata: Metadata = {
  title: "Record Am — Sales, stock, expenses? Record am!",
  description:
    "Free offline-first bookkeeping & inventory app built for Nigerian trade. Log sales, track inventory, manage debts, and close each business day with total clarity. Invite-only test: request access by WhatsApp, email or the form on this page.",
  icons: {
    icon: "/icon.png",
    shortcut: "/icon.png",
    apple: "/icon.png",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className="antialiased min-h-screen">
        <SmoothScroll />
        {children}
      </body>
    </html>
  );
}
