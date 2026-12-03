import { emailRequestUrl, whatsappRequestUrl, WHATSAPP_DISPLAY } from "@/config/contact";
import Icon from "@/components/ra/Icon";
import RequestForm from "./RequestForm";

export default function RequestAccess() {
  return (
    <section id="request-access" className="scroll-mt-16">
      <div className="mx-auto w-full max-w-[1160px] px-5 sm:px-8 py-20 lg:py-28 grid lg:grid-cols-[1fr_1.15fr] gap-12 lg:gap-16 items-start">
        <div className="lg:sticky lg:top-24">
          <p className="text-[13.5px] font-semibold text-ra-brand-text mb-3">Request access</p>
          <h2 className="text-[32px] sm:text-[42px] leading-[1.08] font-semibold tracking-[-1.4px]">Start keeping better records.</h2>
          <p className="text-[17px] sm:text-[18px] leading-[1.55] text-ra-graphite mt-4">
            Record Am is being tested with a small group of shops. Tell me about your business and I{"'"}ll get back to you myself with the
            Android app or access to the web app.
          </p>
          <div className="flex flex-col sm:flex-row gap-3 mt-8">
            <a
              href={whatsappRequestUrl()}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center justify-center gap-2.5 min-h-[54px] px-6 rounded-2xl bg-[#25D366] text-[#062b16] text-[16.5px] font-semibold hover:opacity-90 active:scale-[0.97] transition"
            >
              <WhatsAppIcon />
              Request on WhatsApp
            </a>
            <a
              href={emailRequestUrl()}
              className="inline-flex items-center justify-center gap-2.5 min-h-[54px] px-6 rounded-2xl bg-ra-card border border-ra-line text-[16.5px] font-semibold hover:border-ra-line-strong active:scale-[0.97] transition"
            >
              <Icon name="mail" size={19} />
              Request by email
            </a>
          </div>
          <p className="text-[14px] text-ra-stone mt-4">WhatsApp {WHATSAPP_DISPLAY}, or fill in the short form.</p>
          <div className="hidden lg:block mt-10 rounded-[24px] overflow-hidden aspect-[4/3] bg-ra-paper-deep">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/merchant-recording.jpg" alt="A shopkeeper recording the day's sales on his phone" className="w-full h-full object-cover" />
          </div>
        </div>
        <RequestForm />
      </div>
    </section>
  );
}

function WhatsAppIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M17.47 14.38c-.3-.15-1.76-.87-2.03-.97-.27-.1-.47-.15-.67.15-.2.3-.77.97-.94 1.17-.17.2-.35.22-.64.07-.3-.15-1.26-.46-2.39-1.48-.88-.79-1.48-1.76-1.65-2.06-.17-.3-.02-.46.13-.6.13-.14.3-.35.45-.52.15-.17.2-.3.3-.5.1-.2.05-.37-.02-.52-.08-.15-.67-1.61-.92-2.2-.24-.58-.49-.5-.67-.51h-.57c-.2 0-.52.07-.79.37-.27.3-1.04 1.02-1.04 2.48s1.06 2.88 1.21 3.08c.15.2 2.1 3.2 5.08 4.48.71.31 1.26.49 1.69.63.71.23 1.36.2 1.87.12.57-.09 1.76-.72 2.01-1.41.25-.7.25-1.29.17-1.41-.07-.13-.27-.2-.57-.35zM12.05 21.5h-.01a9.4 9.4 0 0 1-4.79-1.31l-.34-.2-3.56.93.95-3.47-.22-.36a9.4 9.4 0 0 1-1.44-5.01c0-5.2 4.23-9.43 9.43-9.43a9.37 9.37 0 0 1 9.42 9.44c0 5.2-4.23 9.42-9.44 9.42zm8.02-17.45A11.27 11.27 0 0 0 12.05.72C5.8.72.72 5.8.72 12.05c0 2 .52 3.94 1.51 5.66L.63 23.5l5.92-1.55a11.3 11.3 0 0 0 5.5 1.4h.01c6.25 0 11.33-5.08 11.33-11.33 0-3.03-1.18-5.87-3.32-8.01z" />
    </svg>
  );
}
