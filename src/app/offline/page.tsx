import type { Metadata } from "next";
import RaRoot from "@/components/ra/RaRoot";
import BrandMark from "@/components/ra/BrandMark";
import { appMetadata, appViewport } from "@/lib/appMetadata";
import OfflineActions from "./OfflineActions";

export const metadata: Metadata = { ...appMetadata, title: "Offline · Record Am" };
export const viewport = appViewport;
export const dynamic = "force-static";

/** Served by the service worker when a page isn't available offline. Contains no account data. */
export default function OfflinePage() {
  return (
    <RaRoot>
      <div className="min-h-dvh flex items-center justify-center px-6">
        <div className="max-w-[380px] w-full">
          <BrandMark size={52} className="mb-7" />
          <h1 className="text-[30px] leading-[36px] font-semibold tracking-[-0.9px]">You&apos;re offline</h1>
          <p className="text-[16px] leading-[23px] text-ra-graphite mt-2.5 mb-8">
            This page needs the internet. Check your connection; it reloads by itself when you&apos;re back online.
          </p>
          <OfflineActions />
        </div>
      </div>
    </RaRoot>
  );
}
