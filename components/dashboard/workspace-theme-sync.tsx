"use client";

import { useLayoutEffect } from "react";

export function applyWorkspaceThemeFromStorage() {
  if (typeof window === "undefined") return;

  const savedTheme = localStorage.getItem("vi-fleet-theme") || "light";
  const savedAccent = localStorage.getItem("vi-fleet-accent") || "blue";

  const prefersDark = window.matchMedia("(prefers-color-scheme: dark)").matches;
  const resolvedTheme =
    savedTheme === "dark" || (savedTheme === "system" && prefersDark)
      ? "dark"
      : "light";

  const root = document.documentElement;
  
  // Add or remove dark class for Tailwind
  if (resolvedTheme === "dark") {
    root.classList.add("dark");
  } else {
    root.classList.remove("dark");
  }
  
  root.setAttribute("data-vi-theme", resolvedTheme);
  root.setAttribute("data-vi-accent", savedAccent);
}

// Run immediately when module loads (before React renders)
if (typeof window !== "undefined") {
  applyWorkspaceThemeFromStorage();
}

export default function WorkspaceThemeSync() {
  // useLayoutEffect runs synchronously before paint, minimizing FOUC
  useLayoutEffect(() => {
    applyWorkspaceThemeFromStorage();

    const mediaQuery = window.matchMedia("(prefers-color-scheme: dark)");
    const handleChange = () => applyWorkspaceThemeFromStorage();

    window.addEventListener("vi-fleet-theme-change", handleChange);
    window.addEventListener("storage", handleChange);
    mediaQuery.addEventListener("change", handleChange);

    return () => {
      window.removeEventListener("vi-fleet-theme-change", handleChange);
      window.removeEventListener("storage", handleChange);
      mediaQuery.removeEventListener("change", handleChange);
    };
  }, []);

  return null;
}