import type { Metadata } from "next";
import Script from "next/script";
import "./globals.css";

export const metadata: Metadata = {
  title: "Record Am — Sales, stock, expenses? Record am!",
  description:
    "The record book for Nigerian shops: sales, stock, expenses and customer debts, with WhatsApp receipts and daily cash balance. Works offline, on Android and in the browser. Invite-only while in testing.",
  icons: {
    icon: "/icon.png",
    shortcut: "/icon.png",
    apple: "/icons/apple-touch-icon.png",
  },
};

// Applies a saved Light/Dark choice before first paint (no flash). The key
// matches the phone app's and survives sign-out on purpose: it's a display
// preference, not account data.
const THEME_SCRIPT = `try{var t=localStorage.getItem('recordam.theme');if(t==='light'||t==='dark')document.documentElement.dataset.theme=t}catch(e){}`;

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body className="antialiased min-h-screen">
        <Script id="ra-theme" strategy="beforeInteractive">
          {THEME_SCRIPT}
        </Script>
        {children}
      </body>
    </html>
  );
}
