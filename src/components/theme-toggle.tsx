"use client";

import { Moon, Sun } from "lucide-react";
import { useSyncExternalStore } from "react";

type Theme = "dark" | "light";

function systemTheme(): Theme {
  return window.matchMedia("(prefers-color-scheme: dark)").matches
    ? "dark"
    : "light";
}

const themeChangeEvent = "jobpilot-theme-change";

function browserTheme(): Theme {
  const stored = localStorage.getItem("jobpilot-theme");
  return stored === "dark" || stored === "light" ? stored : systemTheme();
}

function subscribeToTheme(callback: () => void): () => void {
  window.addEventListener("storage", callback);
  window.addEventListener(themeChangeEvent, callback);
  return () => {
    window.removeEventListener("storage", callback);
    window.removeEventListener(themeChangeEvent, callback);
  };
}

export function ThemeToggle() {
  // The server snapshot keeps hydration deterministic; ThemeScript applies the
  // browser's saved value before paint and this store catches up afterward.
  const theme = useSyncExternalStore(subscribeToTheme, browserTheme, () => "light");

  function toggleTheme() {
    const nextTheme = theme === "dark" ? "light" : "dark";
    document.documentElement.dataset.theme = nextTheme;
    localStorage.setItem("jobpilot-theme", nextTheme);
    window.dispatchEvent(new Event(themeChangeEvent));
  }

  const Icon = theme === "dark" ? Sun : Moon;

  return (
    <button
      type="button"
      aria-label="Toggle theme"
      onClick={toggleTheme}
      className="flex size-11 items-center justify-center rounded-[var(--radius-control)] border border-[var(--border)] text-[var(--text-secondary)]"
    >
      <Icon size={20} strokeWidth={1.75} />
    </button>
  );
}
