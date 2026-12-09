"use client";

import Link from "next/link";
import { useState, useSyncExternalStore } from "react";

// What the cat says, on the picture. Short: it must fit 400px at fontSize 40.
const CAT_SAYS = [
  "404",
  "not found",
  "are you lost?",
  "wrong turn",
  "nope",
  "no page here",
  "who sent you?",
  "page? I ate it",
];

// The button back to the schedule. Each fits one line on a 320px phone. The first is what the server renders (and without JS).
const GO_BACK = [
  "Less cat, more pickleball 🏓",
  "Cats later, sports now 🏀",
  "I came to play, not pet 🏓",
  "The cat says go play 🐈🏃‍♂️",
  "Back to the courts 🏃‍♂️💨",
];

// Picked once per page load in the browser, like CoffeeNudge; the server renders the empty box.
const random = <T,>(list: T[]) => list[Math.floor(Math.random() * list.length)];
const pick = { says: random(CAT_SAYS), goBack: random(GO_BACK) };
const subscribe = () => () => {};

/** A random cat from cataas.com (a new one each load: it sends `no-store`) and a way back. */
export default function NotFound() {
  const picked = useSyncExternalStore(
    subscribe,
    () => pick,
    () => null,
  );
  const [catFailed, setCatFailed] = useState(false);
  return (
    <div className="not-found">
      <h1 className="page-title">404: this page didn&rsquo;t drop in 💀</h1>
      {!picked ? (
        <span className="not-found-cat" />
      ) : (
        !catFailed && (
          // eslint-disable-next-line @next/next/no-img-element -- a remote random image; next/image would cache one cat
          <img
            className="not-found-cat"
            // No cookies: cataas sets one, which Firefox rejects with a console warning.
            crossOrigin="anonymous"
            src={`https://cataas.com/cat/says/${encodeURIComponent(picked.says)}?fontSize=40&fontColor=white&width=400&height=300`}
            alt={`A cat saying “${picked.says}”`}
            width={400}
            height={300}
            onError={() => setCatFailed(true)}
          />
        )
      )}
      <Link href="/" className="button not-found-link">
        {picked?.goBack ?? GO_BACK[0]} <span aria-hidden="true">→</span>
      </Link>
    </div>
  );
}
