import Link from "next/link";
import { BookOpen, Bot, FileText, Folder, HandHeart, Map, Play, Plug, Settings, Target, Users, Wrench } from "lucide-react";
import { connection } from "next/server";
import { AppShell } from "@/components/app-shell";

const destinations = [
  { href: "/aftercare", icon: HandHeart, label: "Relationship care" },
  { href: "/tour", icon: Map, label: "Guided tour" },
  { href: "/ideal-customer", icon: Target, label: "Target and fit" },
  { href: "/command-center", icon: Play, label: "Run agents" },
  { href: "/applications", icon: FileText, label: "Applications" },
  { href: "/contacts", icon: Users, label: "Contacts" },
  { href: "/documents", icon: Folder, label: "Documents" },
  { href: "/ops", icon: Wrench, label: "AI Toolkit" },
  { href: "/goals", icon: Target, label: "Goals" },
  { href: "/agents", icon: Bot, label: "Agents" },
  { href: "/integrations", icon: Plug, label: "Integrations" },
  { href: "/settings", icon: Settings, label: "Settings" },
  { href: "/playbook", icon: BookOpen, label: "Playbook" },
] as const;

export default async function MorePage() {
  await connection();

  return (
    <AppShell active="more">
      <section className="rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--bg-surface)] p-4 shadow-[var(--shadow-card)] md:p-5">
        <h1 className="text-[22px] font-semibold">More</h1>
        <nav aria-label="More destinations" className="mt-4 divide-y divide-[var(--border)]">
          {destinations.map(({ href, icon: Icon, label }) => (
            <Link key={href} href={href} className="flex min-h-14 items-center gap-3 py-2 text-[14px] font-medium">
              <Icon size={20} className="text-[var(--accent)]" strokeWidth={1.75} />
              {label}
            </Link>
          ))}
        </nav>
      </section>
    </AppShell>
  );
}
