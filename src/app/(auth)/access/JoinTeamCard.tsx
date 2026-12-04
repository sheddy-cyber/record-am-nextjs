"use client";

import { useState } from "react";
import { JoinTeam, type JoinResult } from "@/components/app/GetStarted";
import { Notice } from "@/components/ra/ui";
import { ROLE_LABEL } from "@/lib/shared/constants";

/**
 * Staff waiting on the access page can join their shop's team. Staff of a
 * business whose owner has web access get it too, and go straight in.
 */
export default function JoinTeamCard() {
  const [joined, setJoined] = useState<JoinResult | null>(null);
  if (joined)
    return (
      <Notice tone="success">
        {`You've joined ${joined.businessName} as ${ROLE_LABEL[joined.role]?.toLowerCase() ?? joined.role}${joined.staffId ? ` (Staff ID ${joined.staffId})` : ""}. The web app isn't open for this business yet, so use the Record Am app for now. You can come back here once your access is approved.`}
      </Notice>
    );
  return (
    <section className="mt-8 pt-6 border-t border-ra-line">
      <h2 className="text-[16px] font-semibold">Working in a shop that uses Record Am?</h2>
      <p className="text-[14px] text-ra-graphite mt-1 mb-4">Paste the Business ID the owner shared with you to join their team.</p>
      <JoinTeam
        embedded
        onJoined={(result) => {
          if (result.next) window.location.assign(result.next);
          else setJoined(result);
        }}
      />
    </section>
  );
}
