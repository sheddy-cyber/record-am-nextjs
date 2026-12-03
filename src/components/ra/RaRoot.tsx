import { geist } from "@/app/fonts";

/** Puts a page in the phone app's design system: Geist, the app palette, light or deep dark. */
export default function RaRoot({ children }: { children: React.ReactNode }) {
  return <div className={`${geist.variable} ra-app`}>{children}</div>;
}
