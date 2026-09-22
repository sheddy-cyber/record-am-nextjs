import Image from "next/image";

export default function Footer() {
  return (
    <footer className="bg-dark text-white py-16 border-t border-white/10">
      <div className="max-w-6xl mx-auto px-6">
        <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-10 pb-12 border-b border-white/10">
          {/* Brand & Slogan */}
          <div className="max-w-md">
            <div className="flex items-center gap-3 mb-4">
              <div className="w-9 h-9 rounded-xl bg-warm border border-white/10 flex items-center justify-center p-1.5">
                <Image src="/logo.png" alt="Record Am" width={24} height={24} className="object-contain" />
              </div>
              <span className="text-white font-black text-[20px] tracking-tight">Record Am</span>
            </div>
            <p className="text-[#ff6b35] text-[16px] font-bold tracking-tight mb-2">
              Sales, stock, expenses? Record am!
            </p>
            <p className="text-dark-muted text-[13px] leading-relaxed font-normal">
              A high-precision, offline-first mobile assistant engineered specifically for retail businesses across Nigeria.
            </p>
          </div>

          {/* Direct Navigation Links */}
          <div className="flex flex-wrap gap-x-10 gap-y-3 text-[14px] font-semibold text-dark-muted">
            <a href="#features" className="hover:text-white transition-colors">
              Features
            </a>
            <a href="#calculator" className="hover:text-white transition-colors">
              P&amp;L Estimator
            </a>
            <a href="#faq" className="hover:text-white transition-colors">
              FAQ
            </a>
            <a href="#download" className="hover:text-accent transition-colors">
              Download APK
            </a>
          </div>
        </div>

        {/* Bottom Colophon Bar with Tester Contact */}
        <div className="pt-8 flex flex-col sm:flex-row items-center justify-between gap-4 text-[12px] text-dark-muted font-medium">
          <span>
            © {new Date().getFullYear()} Record Am · Android Test Build
          </span>
          <div className="flex flex-wrap items-center gap-5 sm:gap-6">
            <a
              href="https://wa.me/2349023470238?text=Hi%20Shedrach,%20I'm%20testing%20the%20Record%20Am%20APK.%20Here%27s%20my%20feedback:"
              target="_blank"
              rel="noopener noreferrer"
              className="text-[#25D366] hover:underline font-semibold"
            >
              Feedback: 09023470238
            </a>
            <a
              href="mailto:christophershedrach61@gmail.com?subject=Record%20Am%20APK%20Feedback"
              className="hover:text-white transition-colors"
            >
              christophershedrach61@gmail.com
            </a>
            <span>
              Engineered by{" "}
              <a
                href="https://krisshedrach.dev"
                target="_blank"
                rel="noopener noreferrer"
                className="text-accent hover:underline font-bold"
              >
                Kris Shedrach
              </a>
            </span>
          </div>
        </div>
      </div>
    </footer>
  );
}
