"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";

/** Discourages copying the public pages (right click, view source, save, dragging photos). The panel is left alone. */
export function Guard() {
  const admin = usePathname().startsWith("/admin");
  useEffect(() => {
    if (admin) return;
    const field = (t: EventTarget | null) => t instanceof HTMLElement && !!t.closest("input,textarea,select,a");
    const menu = (e: MouseEvent) => { if (!field(e.target)) e.preventDefault(); };
    const keys = (e: KeyboardEvent) => {
      const mod = e.ctrlKey || e.metaKey;
      const tools = mod && (e.shiftKey || e.altKey) && ["KeyI", "KeyJ", "KeyC"].includes(e.code);
      if (e.code === "F12" || tools || (mod && (e.code === "KeyU" || e.code === "KeyS"))) e.preventDefault();
    };
    const drag = (e: DragEvent) => { if (e.target instanceof HTMLImageElement) e.preventDefault(); };
    document.addEventListener("contextmenu", menu);
    document.addEventListener("keydown", keys, true);
    document.addEventListener("dragstart", drag);
    return () => {
      document.removeEventListener("contextmenu", menu);
      document.removeEventListener("keydown", keys, true);
      document.removeEventListener("dragstart", drag);
    };
  }, [admin]);
  return null;
}
