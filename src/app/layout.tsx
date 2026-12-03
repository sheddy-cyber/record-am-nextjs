import type { Metadata } from "next";
import Script from "next/script";
import "./globals.css";

export const metadata: Metadata = {
  title: "Record Am — Sales, stock, expenses? Record am!",
  description:
    "Free offline-first bookkeeping & inventory app built for Nigerian trade. Log sales, track inventory, manage debts, and close each business day with total clarity. Invite-only test: request access by WhatsApp, email or the form on this page.",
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
