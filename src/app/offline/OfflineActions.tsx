"use client";

import { useEffect } from "react";
import { Button, ButtonLink } from "@/components/ra/ui";

export default function OfflineActions() {
  useEffect(() => {
    const back = () => window.location.reload();
    window.addEventListener("online", back);
    return () => window.removeEventListener("online", back);
  }, []);
  return (
    <div className="flex flex-col gap-2.5">
      <Button size="lg" full icon="refresh-cw" onClick={() => window.location.reload()}>
        Try again
      </Button>
      <ButtonLink href="/app" variant="secondary" size="lg" full external>
        Open Record Am
      </ButtonLink>
    </div>
  );
}
