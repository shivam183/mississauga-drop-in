"use client";

import Link from "next/link";
import { useEffect, type ReactNode } from "react";

/** The last card before a "Show more" link opened with the keyboard: focus goes to the one after it. */
let lastCard: Element | null = null;

/**
 * "Show more": adds cards above itself. With Enter, focus moves on to the first new card, as the
 * link ends up below them all, or is gone. After a tap nothing moves.
 */
export function MoreLink({
  href,
  className,
  children,
}: {
  href: string;
  className: string;
  children: ReactNode;
}) {
  return (
    <Link
      href={href}
      className={className}
      scroll={false}
      onClick={(event) => {
        // A new tab or window: nothing is added here.
        if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
        const link = event.currentTarget;
        const above = [...document.querySelectorAll("main article")].filter(
          (card) => card.compareDocumentPosition(link) & Node.DOCUMENT_POSITION_FOLLOWING,
        );
        lastCard = event.detail === 0 ? (above.at(-1) ?? null) : null; // 0: Enter, not a tap
      }}
    >
      {children}
    </Link>
  );
}

/** In a list with a MoreLink: moves the focus once `shown`, the number of cards, has changed. */
export function FocusNewCards({ shown }: { shown: number }) {
  useEffect(() => {
    const from = lastCard;
    lastCard = null;
    if (!from?.isConnected) return;
    const cards = [...document.querySelectorAll("main article")];
    cards[cards.indexOf(from) + 1]?.querySelector<HTMLElement>("a[href]")?.focus();
  }, [shown]);
  return null;
}
