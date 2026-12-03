"use client";

import { useEffect } from "react";
import { clearLocalData } from "@/lib/client/clearLocalData";

/** A rejected or revoked account must not keep any business data on this device. */
export default function ClearOnBlocked() {
  useEffect(() => {
    void clearLocalData("/access");
  }, []);
  return null;
}
