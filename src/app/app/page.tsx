"use client";

import { useAppSession, firstName } from "@/components/app/AppSession";
import { InstallCard } from "@/components/app/Install";
import { EmptyState, PageHeader } from "@/components/app/Page";
import { useSyncExternalStore } from "react";

// Same greeting rule as the phone app's Home.
const greeting = () => {
  const hour = new Date().getHours();
  if (hour < 12) return "Good morning";
  if (hour < 17) return "Good afternoon";
  return "Good evening";
};
const noop = () => () => {};

export default function HomePage() {
  const { session } = useAppSession();
  const hello = useSyncExternalStore(noop, greeting, () => "Welcome");
  const today = useSyncExternalStore(
    noop,
    () => new Intl.DateTimeFormat("en-NG", { weekday: "long", day: "numeric", month: "long" }).format(new Date()),
    () => "",
  );
  return (
    <>
      <PageHeader overline={today} title={`${hello}, ${firstName(session)}`} />
      <div className="flex flex-col gap-5">
        <InstallCard />
        <EmptyState
          icon="trending-up"
          title="Your dashboard is on its way"
          body="Today's sales, stock alerts, debts and expenses from your Record Am account will appear here, the same as in the phone app."
        />
      </div>
    </>
  );
}
