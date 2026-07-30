import { cn } from "@/lib/cn";

export function QuotaRing({
  caption,
  className,
  current,
  label,
  limit,
  size = "default",
  tone = "accent",
}: {
  caption: string;
  className?: string;
  current: number;
  label: string;
  limit: number;
  size?: "default" | "small";
  tone?: "accent" | "warning";
}) {
  const percent = Math.min(100, Math.round((current / limit) * 100));
  const radius = size === "small" ? 30 : 42;
  const width = size === "small" ? 72 : 96;
  const circumference = 2 * Math.PI * radius;
  const strokeDashoffset = circumference - (percent / 100) * circumference;
  const strokeColor = tone === "warning" ? "var(--warning)" : "var(--accent)";

  return (
    <div className={cn("flex flex-col items-center text-center", className)}>
      <div className="relative" style={{ height: width, width }}>
        <svg
          aria-label={`${label}: ${percent}%`}
          className="size-full -rotate-90"
          viewBox={`0 0 ${width} ${width}`}
        >
          <circle
            cx={width / 2}
            cy={width / 2}
            fill="none"
            r={radius}
            stroke="var(--bg-subtle)"
            strokeWidth="8"
          />
          <circle
            cx={width / 2}
            cy={width / 2}
            fill="none"
            r={radius}
            stroke={strokeColor}
            strokeDasharray={circumference}
            strokeDashoffset={strokeDashoffset}
            strokeLinecap="round"
            strokeWidth="8"
            className="transition-[stroke-dashoffset] duration-200 ease-out motion-reduce:transition-none"
          />
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center">
          <strong className="text-[20px] font-bold leading-none text-[var(--text-primary)]">
            {percent}%
          </strong>
          <span className="mt-1 text-[12px] text-[var(--text-muted)]">
            {current} / {limit}
          </span>
        </div>
      </div>
      <p className="mt-3 text-[12px] text-[var(--text-muted)]">{caption}</p>
    </div>
  );
}
