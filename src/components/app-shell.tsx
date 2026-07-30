import Link from "next/link";
import {
  BarChart3,
  Bot,
  BookOpen,
  FileText,
  Folder,
  Home,
  Inbox,
  Kanban,
  LayoutDashboard,
  Menu,
  Map,
  Play,
  Plug,
  Plus,
  Settings,
  Target,
  Users,
  Wrench,
} from "lucide-react";
import { ThemeToggle } from "./theme-toggle";
import { DemoTourProvider } from "./demo-tour-provider";

type NavKey =
  | "agents"
  | "aftercare"
  | "applications"
  | "command"
  | "contacts"
  | "documents"
  | "goals"
  | "home"
  | "idealCustomer"
  | "inbox"
  | "integrations"
  | "more"
  | "pipeline"
  | "playbook"
  | "settings"
  | "stats"
  | "toolkit"
  | "tour";

const primaryNav = [
  { href: "/", icon: LayoutDashboard, key: "home", label: "Dashboard" },
  { href: "/pipeline", icon: Kanban, key: "pipeline", label: "Pipeline" },
  { href: "/ideal-customer", icon: Target, key: "idealCustomer", label: "Target and fit" },
  { href: "/command-center", icon: Play, key: "command", label: "Run agents" },
  { href: "/inbox", icon: Inbox, key: "inbox", label: "Offers and replies" },
  { href: "/applications", icon: FileText, key: "applications", label: "Applications" },
  { href: "/contacts", icon: Users, key: "contacts", label: "Contacts" },
  { href: "/documents", icon: Folder, key: "documents", label: "Documents" },
  { href: "/ops", icon: Wrench, key: "toolkit", label: "AI Toolkit" },
  { href: "/stats", icon: BarChart3, key: "stats", label: "Reports" },
  { href: "/goals", icon: Target, key: "goals", label: "Goals" },
] as const;

const systemNav = [
  { href: "/tour", icon: Map, key: "tour", label: "Guided tour" },
  { href: "/agents", icon: Bot, key: "agents", label: "Agents" },
  { href: "/integrations", icon: Plug, key: "integrations", label: "Integrations" },
  { href: "/settings", icon: Settings, key: "settings", label: "Settings" },
  { href: "/playbook", icon: BookOpen, key: "playbook", label: "Playbook" },
] as const;

const mobileNav = [
  { href: "/", icon: Home, key: "home", label: "Home" },
  { href: "/pipeline", icon: Kanban, key: "pipeline", label: "Pipeline" },
  { href: "/command-center", icon: Play, key: "command", label: "Run" },
  { href: "/inbox", icon: Inbox, key: "inbox", label: "Inbox" },
  { href: "/more", icon: Menu, key: "more", label: "More" },
] as const;

const pageMeta: Record<NavKey, { description: string; title: string }> = {
  agents: { title: "Agents", description: "Monitor task execution and job health." },
  aftercare: { title: "Relationship care", description: "Keep a trusted relationship healthy after day 0." },
  applications: { title: "Applications", description: "Track each role from discovery through outcome." },
  command: { title: "Run agents", description: "Start the next low-cost step in your job-search pipeline." },
  contacts: { title: "Contacts", description: "Keep the people behind each opportunity organized." },
  documents: { title: "Documents", description: "Review briefs and approved outreach materials." },
  goals: { title: "Goals", description: "Keep outreach capacity and cadence on target." },
  home: { title: "Overview", description: "Your mission. Our agents. Maximum impact." },
  idealCustomer: { title: "Target and fit", description: "Match people and companies to the problems you solve." },
  inbox: { title: "Offers and replies", description: "Capture incoming opportunities and prepare the next step." },
  integrations: { title: "Integrations", description: "See the configured agent and email connections." },
  more: { title: "More", description: "Open the rest of your JobPilot workspace." },
  pipeline: { title: "Pipeline", description: "Move every lead toward a booked call." },
  playbook: { title: "Playbook", description: "A simple operating guide for JobPilot." },
  settings: { title: "Settings", description: "Configure JobPilot's operating defaults." },
  stats: { title: "Reports", description: "Measure results, spend, and agent quality." },
  toolkit: { title: "AI Toolkit", description: "Inspect task health, review queues, and agent operations." },
  tour: { title: "Guided tour", description: "Show how JobPilot turns a lead into a lasting relationship." },
};

function LogoMark() {
  return (
    <span className="flex size-8 items-center justify-center rounded-[var(--radius-control)] bg-[var(--accent-soft)] text-[var(--accent)]">
      <Bot size={20} strokeWidth={1.75} />
    </span>
  );
}

function SidebarLink({
  active,
  href,
  icon: Icon,
  label,
}: {
  active: boolean;
  href: string;
  icon: typeof LayoutDashboard;
  label: string;
}) {
  return (
    <Link
      href={href}
      aria-current={active ? "page" : undefined}
      className={`flex min-h-11 items-center gap-3 rounded-[var(--radius-control)] px-3 text-[14px] font-medium ${
        active
          ? "bg-[var(--accent-soft)] text-[var(--accent)]"
          : "text-[var(--text-secondary)]"
      }`}
    >
      <Icon size={20} strokeWidth={1.75} />
      <span>{label}</span>
    </Link>
  );
}

export function AppShell({
  active,
  children,
}: {
  active: NavKey;
  children: React.ReactNode;
}) {
  const meta = pageMeta[active];

  return (
    <DemoTourProvider>
      <div className="min-h-screen bg-[var(--bg-canvas)] text-[var(--text-primary)]">
      <aside className="fixed left-0 top-0 z-20 hidden h-screen w-60 border-r border-[var(--border)] bg-[var(--bg-surface)] p-5 xl:block">
        <Link href="/" className="mb-8 flex min-h-11 items-center gap-3">
          <LogoMark />
          <span className="text-[14px] font-semibold">Mission Control</span>
        </Link>
        <nav aria-label="Primary" className="space-y-1">
          {primaryNav.map((item) => (
            <SidebarLink
              key={item.key}
              active={item.key === active}
              href={item.href}
              icon={item.icon}
              label={item.label}
            />
          ))}
        </nav>
        <div className="my-8 h-px bg-[var(--border)]" />
        <p className="mb-3 px-3 text-[12px] font-medium uppercase text-[var(--text-muted)]">
          System
        </p>
        <nav aria-label="System" className="space-y-1">
          {systemNav.map((item) => (
            <SidebarLink
              key={item.key}
              active={item.key === active}
              href={item.href}
              icon={item.icon}
              label={item.label}
            />
          ))}
        </nav>
      </aside>
      <header className="sticky top-0 z-10 flex min-h-16 items-center justify-between border-b border-[var(--border)] bg-[var(--bg-surface)] px-4 xl:hidden">
        <Link href="/" className="flex min-h-11 items-center gap-3">
          <LogoMark />
          <span className="text-[14px] font-semibold">Mission Control</span>
        </Link>
        <ThemeToggle />
      </header>
      <main className="pb-[calc(88px+env(safe-area-inset-bottom))] xl:ml-60 xl:pb-8">
        <div className="mx-auto max-w-[1400px] px-4 py-4 md:px-6 xl:px-8">
          <div className="mb-5 hidden items-center justify-between gap-4 xl:flex">
            <div className="min-w-0">
              <h1 className="text-[22px] font-semibold leading-tight">
                {meta.title}
              </h1>
              <p className="mt-1 text-[14px] text-[var(--text-secondary)]">
                {meta.description}
              </p>
            </div>
            <div className="flex items-center gap-3">
              <Link
                href="/tour"
                className="inline-flex min-h-11 items-center gap-2 rounded-[var(--radius-control)] border border-[var(--border)] px-3 text-[14px] font-medium text-[var(--text-secondary)]"
              >
                <Map size={18} strokeWidth={1.75} />
                Demo tour
              </Link>
              <Link
                href="/pipeline?new=1"
                className="inline-flex min-h-11 items-center gap-2 rounded-[var(--radius-control)] bg-[var(--accent)] px-4 text-[14px] font-medium text-[var(--bg-surface)]"
              >
                <Plus size={20} strokeWidth={1.75} />
                Add lead
              </Link>
              <ThemeToggle />
            </div>
          </div>
          {children}
        </div>
      </main>
      <nav
        aria-label="Mobile"
        className="fixed bottom-0 left-0 right-0 z-20 grid grid-cols-5 border-t border-[var(--border)] bg-[var(--bg-surface)] px-2 pb-[env(safe-area-inset-bottom)] pt-2 xl:hidden"
      >
        {mobileNav.map((item) => {
          const Icon = item.icon;
          const selected = item.key === active;
          return (
            <Link
              key={item.key}
              href={item.href}
              aria-current={selected ? "page" : undefined}
              className={`flex min-h-14 flex-col items-center justify-center gap-1 rounded-[var(--radius-control)] text-[12px] font-medium ${
                selected ? "text-[var(--accent)]" : "text-[var(--text-muted)]"
              }`}
            >
              <Icon size={20} strokeWidth={1.75} />
              {item.label}
            </Link>
          );
        })}
      </nav>
      </div>
    </DemoTourProvider>
  );
}
