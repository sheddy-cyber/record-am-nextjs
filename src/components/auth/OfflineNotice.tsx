"use client";

import { Notice } from "@/components/ra/ui";
import { useOnline } from "@/components/ra/useOnline";

export default function OfflineNotice({ text = "You're offline. Signing in needs a connection." }: { text?: string }) {
  const online = useOnline();
  if (online) return null;
  return (
    <Notice tone="danger" icon="wifi-off">
      {text}
    </Notice>
  );
}
