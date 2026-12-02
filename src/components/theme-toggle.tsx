"use client";

import { Laptop, Moon, Sun } from "lucide-react";
import { useEffect, useSyncExternalStore } from "react";

type Theme = "light" | "dark" | "system";

export function ThemeToggle() {
  const theme = useSyncExternalStore(
    (callback) => {
      window.addEventListener("display-theme-change", callback);
      return () => window.removeEventListener("display-theme-change", callback);
    },
    () => (localStorage.getItem("display-theme") as Theme | null) || "system",
    () => "system"
  );
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
  }, [theme]);
  const cycle = () => {
    const next: Theme = theme === "system" ? "light" : theme === "light" ? "dark" : "system";
    localStorage.setItem("display-theme", next);
    window.dispatchEvent(new Event("display-theme-change"));
  };
  const Icon = theme === "light" ? Sun : theme === "dark" ? Moon : Laptop;
  return (
    <button className="icon-button" onClick={cycle} aria-label={`Tema: ${theme}`} title={`Tema: ${theme}`}>
      <Icon size={18} />
    </button>
  );
}
