"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import { areaOfSessionId } from "@/models/session";

type Area = "dropin" | "programs" | "library";

function areaFromUrl(pathname: string, session: string | null): Area {
  if (pathname.startsWith("/registered")) return "programs";
  if (pathname === "/library" || pathname.startsWith("/library/")) return "library";
  // A library program's details (popup or page) are /activity/{id}?session=l…: stay on Library.
  if (pathname.startsWith("/activity/") && areaOfSessionId(session) === "library") return "library";
  return "dropin";
}

/**
 * Drop-in | Registered | Library in the header: single visits, programs you
 * register for, and the libraries' programs.
 */
export function AreaTabs() {
  const pathname = usePathname();
  const fromPath = areaFromUrl(pathname, useSearchParams().get("session"));
  // The pill slides at the tap, not when the new page arrives; the URL takes over once it does.
  const [picked, setPicked] = useState<{ area: Area; from: string } | null>(null);
  const current = picked && picked.from === pathname ? picked.area : fromPath;
  return <Tabs current={current} onPick={(area) => setPicked({ area, from: pathname })} />;
}

/** The toggle itself; `null` (no pill) while the path streams in. */
export function Tabs({ current, onPick }: { current: Area | null; onPick?: (area: Area) => void }) {
  const nav = useRef<HTMLElement>(null);
  // The pill's place under the current tab. Tabs differ in width, so it's measured
  // (again when the toggle resizes: fonts loading, the window crossing a breakpoint).
  const [pill, setPill] = useState<{ left: number; width: number } | null>(null);
  useLayoutEffect(() => {
    const el = nav.current;
    if (!el) return;
    const measure = () => {
      const tab = el.querySelector<HTMLElement>('[aria-current="page"]');
      const next = tab ? { left: tab.offsetLeft, width: tab.offsetWidth } : null;
      // The observer's first call repeats the measure above: skip a render that changes nothing.
      setPill((now) =>
        now && next && now.left === next.left && now.width === next.width ? now : next,
      );
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, [current]);

  const tab = (area: Area, href: string, label: string) => (
    <Link
      href={href}
      aria-current={current === area ? "page" : undefined}
      onClick={(event) => {
        // A new tab or window doesn't change this page.
        if (!(event.metaKey || event.ctrlKey || event.shiftKey || event.altKey)) onPick?.(area);
      }}
    >
      {label}
    </Link>
  );
  return (
    <nav
      ref={nav}
      className="area-tabs"
      aria-label="Area"
      data-measured={pill ? "" : undefined}
      style={
        pill
          ? ({
              "--pill-left": `${pill.left}px`,
              "--pill-width": `${pill.width}px`,
            } as CSSProperties)
          : undefined
      }
    >
      {tab("dropin", "/", "Drop-in")}
      {tab("programs", "/registered", "Registered")}
      {tab("library", "/library", "Library")}
    </nav>
  );
}
