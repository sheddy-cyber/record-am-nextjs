import RaRoot from "@/components/ra/RaRoot";
import { appMetadata, appViewport } from "@/lib/appMetadata";

export const metadata = appMetadata;
export const viewport = appViewport;

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return <RaRoot>{children}</RaRoot>;
}
