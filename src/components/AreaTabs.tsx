"use client";

import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import { areaOfSessionId } from "@/models/session";

type Area = "dropin" | "programs" | "library";

const AREAS: { area: Area; href: string; label: string }[] = [
  { area: "dropin", href: "/", label: "Drop-in" },
  { area: "programs", href: "/registered", label: "Registered" },
  { area: "library", href: "/library", label: "Library" },
];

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
  // Forgotten once the page changes, or coming back to this one without a tab (Back, a link)
  // would show the old pick again.
  if (picked && picked.from !== pathname) setPicked(null);
  const current = picked && picked.from === pathname ? picked.area : fromPath;
  const pick = (area: Area) => setPicked({ area, from: pathname });
  const drag = useSwipeBetweenAreas(pathname, current, pick);
  return <Tabs current={current} onPick={pick} drag={drag} />;
}

/**
 * How far a sideways swipe must go to switch, how far the finger moves for the
 * pill to reach the next tab, and how far in from the screen's edges a swipe
 * must start (the edges are the browser's Back/Forward).
 */
const SWIPE_PX = 70;
const PILL_TRAVEL_PX = 160;
const EDGE_PX = 24;

/**
 * On a tab's own page (not under a popup or on a details page), a sideways
 * swipe moves to the tab beside it: left for the next one, right for the one
 * before. Returns how far along the pill is while the finger is down: -1 to 1,
 * positive toward the next tab; null when not swiping.
 */
function useSwipeBetweenAreas(pathname: string, current: Area, pick: (area: Area) => void) {
  const router = useRouter();
  const [drag, setDrag] = useState<number | null>(null);
  const latest = useRef({ current, pick });
  useEffect(() => {
    latest.current = { current, pick };
  });
  const onTabPage = AREAS.some((a) => a.href === pathname);
  useEffect(() => {
    if (!onTabPage) return;
    let from: { x: number; y: number } | null = null;
    let sideways = false; // the touch went sideways first: the pill follows it
    const neighbour = (dx: number) => {
      const at = AREAS.findIndex((a) => a.area === latest.current.current);
      return AREAS[at + (dx < 0 ? 1 : -1)];
    };
    const onStart = (event: TouchEvent) => {
      const touch = event.touches[0];
      sideways = false;
      from =
        event.touches.length === 1 && swipeCanStart(event.target as Element, touch.clientX)
          ? { x: touch.clientX, y: touch.clientY }
          : null;
    };
    const onMove = (event: TouchEvent) => {
      if (!from) return;
      const dx = event.touches[0].clientX - from.x;
      const dy = event.touches[0].clientY - from.y;
      if (!sideways) {
        if (Math.abs(dx) < 10 && Math.abs(dy) < 10) return;
        // Started up or down: a scroll, not a swipe, for this touch.
        if (Math.abs(dx) < 2 * Math.abs(dy)) {
          from = null;
          return;
        }
        sideways = true;
      }
      // Toward a tab that isn't there (past either end), the pill stays put.
      setDrag(neighbour(dx) ? Math.max(-1, Math.min(1, -dx / PILL_TRAVEL_PX)) : 0);
    };
    const onEnd = (event: TouchEvent) => {
      if (!from) return;
      const touch = event.changedTouches[0];
      const dx = touch.clientX - from.x;
      const dy = touch.clientY - from.y;
      from = null;
      setDrag(null); // the pill slides on to the next tab, or back
      // Mostly sideways, so a scroll that drifts doesn't switch tabs.
      if (Math.abs(dx) < SWIPE_PX || Math.abs(dx) < 2 * Math.abs(dy)) return;
      const next = neighbour(dx);
      if (!next) return;
      latest.current.pick(next.area);
      router.push(next.href);
    };
    const onCancel = () => {
      from = null;
      setDrag(null);
    };
    document.addEventListener("touchstart", onStart, { passive: true });
    document.addEventListener("touchmove", onMove, { passive: true });
    document.addEventListener("touchend", onEnd);
    document.addEventListener("touchcancel", onCancel);
    return () => {
      document.removeEventListener("touchstart", onStart);
      document.removeEventListener("touchmove", onMove);
      document.removeEventListener("touchend", onEnd);
      document.removeEventListener("touchcancel", onCancel);
    };
  }, [onTabPage, router]);
  return drag;
}

/** Not from a screen edge, a field, an open filter sheet, or a row that scrolls sideways (the chips). */
function swipeCanStart(target: Element, x: number) {
  if (x < EDGE_PX || x > window.innerWidth - EDGE_PX) return false;
  if (target.closest("input, textarea, select, dialog")) return false;
  if (document.querySelector('[data-open="true"]')) return false;
  for (let el: Element | null = target; el; el = el.parentElement) {
    if (el.scrollWidth > el.clientWidth && /auto|scroll/.test(getComputedStyle(el).overflowX))
      return false;
  }
  return true;
}

type Box = { left: number; width: number };

/** The toggle itself; `null` (no pill) while the path streams in. `drag`: see useSwipeBetweenAreas. */
export function Tabs({
  current,
  onPick,
  drag = null,
}: {
  current: Area | null;
  onPick?: (area: Area) => void;
  drag?: number | null;
}) {
  const nav = useRef<HTMLElement>(null);
  // Where each tab is, to place the pill under the current one (or between two
  // during a swipe). Tabs differ in width, so they're measured (again when the
  // toggle resizes: fonts loading, the window crossing a breakpoint).
  const [boxes, setBoxes] = useState<Box[] | null>(null);
  useLayoutEffect(() => {
    const el = nav.current;
    if (!el) return;
    const measure = () => {
      const next = [...el.querySelectorAll<HTMLElement>("a")].map((tab) => ({
        left: tab.offsetLeft,
        width: tab.offsetWidth,
      }));
      // The observer's first call repeats the measure above: skip a render that changes nothing.
      setBoxes((now) =>
        now && now.every((b, i) => b.left === next[i].left && b.width === next[i].width)
          ? now
          : next,
      );
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const at = AREAS.findIndex((a) => a.area === current);
  let pill: Box | null = boxes && at >= 0 ? boxes[at] : null;
  const toward = boxes && drag ? boxes[at + Math.sign(drag)] : undefined;
  if (pill && toward && drag) {
    const t = Math.abs(drag);
    pill = {
      left: pill.left + (toward.left - pill.left) * t,
      width: pill.width + (toward.width - pill.width) * t,
    };
  }

  const tab = (area: Area, href: string, label: string) => (
    <Link
      key={area}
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
      data-dragging={drag !== null ? "" : undefined}
      style={
        pill
          ? ({
              "--pill-left": `${pill.left}px`,
              "--pill-width": `${pill.width}px`,
            } as CSSProperties)
          : undefined
      }
    >
      {AREAS.map((a) => tab(a.area, a.href, a.label))}
    </nav>
  );
}
