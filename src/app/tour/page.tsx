import { connection } from "next/server";
import { AppShell } from "@/components/app-shell";
import { GuidedDemoTour } from "@/components/guided-demo-tour";

export default async function TourPage() {
  await connection();

  return (
    <AppShell active="tour">
      <GuidedDemoTour />
    </AppShell>
  );
}
