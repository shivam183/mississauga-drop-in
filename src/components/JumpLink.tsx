"use client";

import Link from "next/link";
import { useEffect, type ReactNode } from "react";

/** The heading a jump made with the keyboard is on its way to: it may still have to load. */
let target: string | null = null;

function focusTarget() {
  const heading = target && document.getElementById(target);
  if (!heading) return;
  target = null;
  heading.focus({ preventScroll: true }); // the link's hash scrolls
}

/** A link to a heading on this page. With Enter, focus goes along, so Tab carries on from there. */
export function JumpLink({ href, children }: { href: string; children: ReactNode }) {
  // After every render: the new cards come with one.
  useEffect(focusTarget);
  return (
    <Link
      href={href}
      prefetch={false}
      onClick={(event) => {
        if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
        const id = href.split("#")[1];
        target = event.detail === 0 ? id : null; // 0: Enter, not a tap
        focusTarget();
        // Next does nothing for the address it's already at: the same jump again, after
        // scrolling away by hand.
        document.getElementById(id)?.scrollIntoView();
      }}
    >
      {children}
    </Link>
  );
}
