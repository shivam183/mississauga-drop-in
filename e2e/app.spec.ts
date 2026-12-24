import { expect, test, type Page } from "@playwright/test";
import { PIN_ICON } from "../src/components/ButtonIcon";

const isPhone = (projectName: string) => projectName === "phone";

/** A real touch swipe from (x, y), `dy` px down (Playwright's mouse makes no touch events). */
async function touchSwipe(page: Page, x: number, y: number, dy: number) {
  const cdp = await page.context().newCDPSession(page);
  const touch = (type: "touchStart" | "touchMove" | "touchEnd", at: number) =>
    cdp.send("Input.dispatchTouchEvent", {
      type,
      touchPoints: type === "touchEnd" ? [] : [{ x, y: at }],
    });
  await touch("touchStart", y);
  for (let i = 1; i <= 6; i++) await touch("touchMove", y + (dy * i) / 6);
  await touch("touchEnd", y + dy);
  await cdp.detach();
}

/** Tests that behave the same at every size run once, at desktop size (see playwright.config.ts). */
const ANY_SIZE = { tag: "@any-size" };

/** The first "enroll online" card on /?type=enroll is the mock's open session; the second is full. */
async function enrollCards(page: Page) {
  await page.goto("/?type=enroll");
  return page.getByRole("article");
}

test("the page never scrolls sideways", async ({ page }) => {
  for (const url of ["/", "/?type=enroll", "/?centre=290&time=morning"]) {
    await page.goto(url);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow, `horizontal overflow on ${url}`).toBeLessThanOrEqual(0);
  }
});

test("Starts in N min counts down while the page is open", ANY_SIZE, async ({ page }) => {
  await page.goto("/");
  // The first session that hasn't started, whatever the time is now.
  const card = page
    .getByRole("article")
    .filter({ hasNotText: /On now|Just started/ })
    .first();
  const name = (await card.getAttribute("aria-label"))!;
  const start = (await card.locator("time").getAttribute("datetime"))!;
  // Its start as an instant: Toronto is 4 or 5 hours behind UTC.
  const hour = new Date(`${start}Z`).toLocaleString("en-CA", {
    timeZone: "America/Toronto",
    timeZoneName: "longOffset",
  });
  const at = new Date(`${start}${/GMT(\S+)/.exec(hour)![1]}`).getTime();

  await page.clock.install({ time: at - 20 * 60_000 });
  await page.reload();
  const same = page.getByRole("article", { name, exact: true }).first();
  await expect(same.getByText("Starts in 20 min", { exact: true })).toBeVisible();
  await page.clock.fastForward("06:00");
  await expect(same.getByText("Starts in 14 min", { exact: true })).toBeVisible();
  await page.clock.fastForward("16:00");
  await expect(same.getByText("Just started", { exact: true })).toBeVisible();
});

test("results are grouped by day and lead with time and centre", async ({ page, isMobile }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 2, name: /^Tomorrow · / })).toBeVisible();
  const card = page.getByRole("article").first();
  // Both ends in full: "6:00 PM – 8:00 PM".
  await expect(card.locator("time")).toHaveText(/^\d{1,2}:\d{2} [AP]M – \d{1,2}:\d{2} [AP]M$/);
  await expect(card.getByText("Burnhamthorpe Community Centre", { exact: true })).toBeVisible();
  // The City's short form on a phone, so a long centre name stays on one line.
  await expect(card.getByText("Burnhamthorpe Cmty Centre", { exact: true })).toBeVisible({
    visible: isMobile,
  });
});

test(
  "a link to one session (?session=) shows just it, with a way back to everything",
  ANY_SIZE,
  async ({ page }) => {
    // Cards no longer have Share (the details popup does), but links made by it still work.
    await page.goto("/");
    const card = page.getByRole("article").first();
    // The card is labelled "<title>, <time>"; its details link carries the session id.
    const title = (await card.getAttribute("aria-label"))!.split(",")[0];
    const details = (await card.getByRole("link", { name: title }).getAttribute("href"))!;
    const session = new URL(details, page.url()).searchParams.get("session")!;
    expect(session).toMatch(/^[de]\d+-\d{12}$/);
    await page.goto(`/?session=${session}`);
    await expect(page.getByRole("article")).toHaveCount(1);
    await expect(page.getByRole("article")).toHaveAttribute(
      "aria-label",
      new RegExp(`^${title}, `),
    );
    await expect(page.getByText("Shared session")).toBeVisible();
    await page.getByRole("link", { name: "Show all sessions" }).click();
    await expect(page).not.toHaveURL(/session=/);
    await expect(page.getByRole("article").nth(1)).toBeVisible();
  },
);

test("a shared link to a session that has ended says so", ANY_SIZE, async ({ page }) => {
  await page.goto("/?session=d1-200001010000");
  await expect(page.getByRole("article")).toHaveCount(0);
  await expect(
    page.getByText("This shared session has ended or is no longer listed."),
  ).toBeVisible();
  await expect(page.getByRole("link", { name: "Show all sessions" })).toHaveAttribute("href", "/");
});

test("the Type filter narrows the list and lives in the URL", async ({ page }, testInfo) => {
  await page.goto("/");
  if (isPhone(testInfo.project.name)) await page.getByRole("button", { name: /^Filters/ }).click();
  const type = page.getByRole("region", { name: "Filters" }).getByLabel("Type");
  await type.selectOption("enroll");
  await expect(page).toHaveURL(/[?&]type=enroll\b/);
  await expect(type).toHaveValue("enroll");
  // No type badge on enroll cards: they're the ones with live spots (and Enroll).
  await expect(
    page
      .getByRole("article")
      .first()
      .getByRole("button", { name: /^Refresh spots left/ }),
  ).toBeVisible();
  await expect(page.getByRole("article").getByText(/^(Drop-in|Enroll online)$/)).toHaveCount(0);
});

test("each part of a day links to its other parts, with the focus for a keyboard", async ({
  page,
}) => {
  await page.goto("/");
  await hydrated(page);
  const jump = page.getByRole("link", { name: "Jump to Evening" }).first();
  const id = (await jump.getAttribute("href"))!.split("#")[1];
  const heading = page.locator(`[id="${id}"]`);
  /** On screen, just under the day's stuck heading. */
  const landed = () =>
    heading.evaluate((el) => {
      const day = el.closest("details")!.querySelector("summary")!.getBoundingClientRect();
      const gap = el.getBoundingClientRect().top - day.bottom;
      return gap >= 0 && gap < 40;
    });
  await jump.click();
  await expect(heading).toHaveText("Evening");
  await expect.poll(landed).toBe(true);

  // The evening links back up; and the same jump works twice, after scrolling away by hand.
  const row = heading.locator("..").getByRole("link");
  await expect(row).toHaveText([/Morning ↑$/, /Afternoon ↑$/]);
  await page.evaluate(() => window.scrollTo(0, 0));
  await jump.click();
  await expect.poll(landed).toBe(true);
  await row.last().click();
  await expect.poll(landed).toBe(false);

  await page.goto("/");
  await hydrated(page);
  await jump.focus();
  await page.keyboard.press("Enter");
  await expect(heading).toBeFocused();
  await expect.poll(landed).toBe(true);
});

test("the filters in use show as pills that each remove their filter", async ({
  page,
}, testInfo) => {
  await page.goto("/?type=enroll&time=morning,evening");
  const pills = page.getByRole("list", { name: "Filters in use" });
  await expect(pills.getByRole("link")).toHaveText(["Enroll online✕", "Morning✕", "Evening✕"]);
  await pills.getByRole("link", { name: "Remove Morning" }).click();
  await expect(page).toHaveURL(/\/\?type=enroll&time=evening$/);
  // The form follows the URL: Morning is unticked, Evening still ticked.
  if (isPhone(testInfo.project.name)) await page.getByRole("button", { name: /^Filters/ }).click();
  const filters = page.getByRole("region", { name: "Filters" });
  await expect(filters.getByRole("checkbox", { name: /Morning/ })).not.toBeChecked();
  await expect(filters.getByRole("checkbox", { name: /Evening/ })).toBeChecked();
});

/** The message in place of an empty list: its heading, its one button and the link under it. */
const noResults = (page: Page, heading: string) => {
  const box = page
    .locator("[class*=noResults]")
    .filter({ has: page.getByText(heading, { exact: true }) });
  return { box, button: box.getByRole("link").first(), other: box.getByRole("link").nth(1) };
};

test("a misspelled search offers the right spelling, not the other lists", async ({ page }) => {
  await page.goto("/?q=pickelball");
  const { box, button, other } = noResults(page, "No drop-in sessions for “pickelball”");
  await expect(
    box.getByText(/^Did you mean “pickleball”\? There are [\d,]+ sessions\.$/),
  ).toBeVisible();
  await expect(other).toHaveText("see all drop-in sessions");
  await expect(button).toHaveText("Search for “pickleball”");
  await button.click();
  await expect(page).toHaveURL(/\/\?q=pickleball$/);
  await expect(page.getByRole("searchbox")).toHaveValue("pickleball");
  await expect(page.getByRole("article").first()).toContainText("Pickleball");
});

test("when the filters hide every match, the button clears them and keeps the search", async ({
  page,
}) => {
  await page.goto("/?q=pickleball&from=2030-01-01&to=2030-01-01");
  const { box, button } = noResults(
    page,
    "No drop-in sessions for “pickleball” with these filters",
  );
  await expect(box.getByText(/^Your filters are hiding [\d,]+ sessions\.$/)).toBeVisible();
  await expect(button).toHaveText("Clear the filters");
  await button.click();
  await expect(page).toHaveURL(/\/\?q=pickleball$/);
  await expect(page.getByRole("article").first()).toContainText("Pickleball");

  // An activity's page keeps its activity.
  await page.goto("/pickleball?from=2030-01-01&to=2030-01-01");
  await expect(button).toHaveAttribute("href", "/?q=pickleball");
});

test("nothing jumps as the list loads: what's under it waits for its length", async ({ page }) => {
  await page.addInitScript(() => {
    const seen = window as unknown as { shift: number; early: boolean };
    seen.shift = 0;
    seen.early = false;
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries())
        seen.shift += (entry as unknown as { value: number }).value;
    }).observe({ type: "layout-shift", buffered: true });
    const look = () => {
      const footer = document.querySelector(".site-footer");
      if (document.querySelector("[data-loading]") && footer?.checkVisibility()) seen.early = true;
      requestAnimationFrame(look);
    };
    look();
  });
  for (const url of ["/", "/?q=zzzz", "/registered"]) {
    await page.goto(url);
    await hydrated(page);
    await expect(page.locator(".site-footer")).toBeVisible();
    const seen = await page.evaluate(() => {
      const { shift, early } = window as unknown as { shift: number; early: boolean };
      return { shift, early };
    });
    expect(seen.early, url).toBe(false);
    expect(seen.shift, url).toBeLessThan(0.05);
  }
});

test("a search with no matches leads to the list that has it", async ({ page }) => {
  await page.goto("/?q=storytime");
  const dropIn = noResults(page, "No drop-in sessions for “storytime”");
  await expect(dropIn.box.getByText(/^The library has \d+ sessions that match\.$/)).toBeVisible();
  await expect(dropIn.button).toHaveText("See library sessions");
  await expect(dropIn.other).toHaveText("search registered programs");
  await dropIn.button.click();
  await expect(page).toHaveURL(/\/library\?q=storytime$/);
  await expect(page.getByRole("article").first()).toContainText("Storytime");

  await page.goto("/registered?q=storytime");
  const registered = noResults(page, "No registered programs for “storytime”");
  await expect(registered.button).toHaveAttribute("href", "/library?q=storytime");
});

test("header tabs keep every letter with text spaced out (WCAG 1.4.12)", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 700 });
  await page.goto("/");
  await hydrated(page);
  const tabs = page.getByRole("navigation", { name: "Area" }).getByRole("link");
  /** Whether each label is cut off. How many lines it takes depends on the font: CI's is wide. */
  const cut = () =>
    tabs.evaluateAll((links) =>
      links.map((link) => {
        const range = document.createRange();
        range.selectNodeContents(link);
        const text = range.getBoundingClientRect();
        const box = link.getBoundingClientRect();
        return link.scrollWidth > link.clientWidth || text.height > box.height;
      }),
    );
  expect(await cut()).toEqual([false, false, false]);
  await page.addStyleTag({
    content:
      "* { line-height: 1.5 !important; letter-spacing: 0.12em !important; word-spacing: 0.16em !important; }",
  });
  expect(await cut()).toEqual([false, false, false]);
});

test("the day row picks Today, Tomorrow, the weekend or any day in one tap", async ({ page }) => {
  await page.goto("/?time=morning");
  const days = page.getByRole("navigation", { name: "Day" });
  await expect(days.getByRole("link")).toHaveText(["Today", "Tomorrow", "Weekend", "Any day"]);
  await expect(days.getByRole("link", { name: "Any day" })).toHaveAttribute("aria-current", "page");

  await days.getByRole("link", { name: "Tomorrow" }).click();
  await expect(page).toHaveURL(/[?&]from=(\d{4}-\d{2}-\d{2})&to=\1\b/);
  await expect(page).toHaveURL(/[?&]time=morning\b/); // other filters stay
  await expect(days.getByRole("link", { name: "Tomorrow" })).toHaveAttribute(
    "aria-current",
    "page",
  );
  const groups = page.locator('section[aria-labelledby^="day-"]');
  await expect(groups).toHaveCount(1);
  await expect(groups.getByRole("heading", { level: 2 })).toHaveText(/^Tomorrow · /);
  // The row shows the day, so it isn't a pill too.
  const pills = page.getByRole("list", { name: "Filters in use" });
  await expect(pills.getByRole("link")).toHaveText(["Morning✕"]);

  await days.getByRole("link", { name: "Any day" }).click();
  await expect(page).not.toHaveURL(/[?&](from|to)=/);

  // A range from a link or the full picker: no day in the row is on, and it's a pill.
  await page.goto("/?from=2030-01-01&to=2030-01-31");
  await expect(days.locator('[aria-current="page"]')).toHaveCount(0);
  await expect(pills.getByRole("link", { name: /^Remove / })).toHaveCount(1);
});

test("activity chips filter in place, keep other filters and toggle off", async ({ page }) => {
  await page.goto("/?type=dropin");
  const chips = page.getByRole("navigation", { name: "Activity" });
  await chips.getByRole("link", { name: "Swim" }).click();
  // The same page, not /swim: the list updates without swapping the whole view.
  await expect(page).toHaveURL(/:\d+\/\?(?=.*type=dropin)(?=.*q=swim)/);
  await expect(page.getByRole("searchbox")).toHaveValue("swim");
  await expect(chips.getByRole("link", { name: "Swim" })).toHaveAttribute("aria-current", "page");
  await expect(page.getByRole("article").first()).toContainText(/swim/i);

  await chips.getByRole("link", { name: "Swim" }).click();
  await expect(page).toHaveURL(/:\d+\/\?type=dropin$/);
  await expect(page.getByRole("searchbox")).toHaveValue("");
});

test("an activity page lists only its sessions; a new search moves to the main list", async ({
  page,
}) => {
  await page.goto("/swim");
  await expect(page).toHaveTitle("Drop-in swimming in Mississauga · Mississauga Drop-In");
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", /\/swim$/);
  await expect(page.getByRole("searchbox")).toHaveValue("swim");
  const cards = page.getByRole("article");
  await expect(cards.first()).toBeVisible();
  for (const label of await cards.evaluateAll((els) => els.map((e) => e.ariaLabel ?? ""))) {
    expect(label).toMatch(/swim/i);
  }
  // Text of its own under the list, linking to the centres with the most swims.
  const about = page.getByRole("region", { name: "About drop-in swimming in Mississauga" });
  await expect(about).toContainText(/upcoming swim sessions are listed at \d+ centres?/);
  await expect(about.getByRole("link").first()).toHaveAttribute("href", /^\/centres\//);

  // Typing searches the main list and the box keeps focus.
  const box = page.getByRole("searchbox");
  await box.selectText();
  await box.pressSequentially("lane", { delay: 50 });
  await expect(page).toHaveURL(/:\d+\/\?q=lane$/);
  await expect(page.getByRole("heading", { level: 1 })).not.toHaveText(/swimming/);
  await expect(page.getByRole("searchbox")).toBeFocused();
});

test(
  "unknown activity slugs are 404s; the sitemap lists the activity pages",
  ANY_SIZE,
  async ({ page, request }) => {
    // Like /activity/{id}: the static shell is sent (200) before the slug is checked.
    for (const url of ["/frisbee", "/calendar", "/centres"]) {
      await page.goto(url);
      await expect(page.getByRole("heading", { name: /^404/ }), url).toBeVisible();
      await expect(page.locator('meta[name="robots"]').first()).toHaveAttribute(
        "content",
        /noindex/,
      );
    }
    const sitemap = await (await request.get("/sitemap.xml")).text();
    expect(sitemap).toContain("<loc>https://mississaugadropin.com/</loc>");
    expect(sitemap).toContain("<loc>https://mississaugadropin.com/table-tennis</loc>");
    expect(sitemap).toMatch(/<lastmod>\d{4}-\d\d-\d\dT[^<]+<\/lastmod>/);
  },
);

test("a centre page lists only its sessions, with its address; Browse links to it", async ({
  page,
}) => {
  await page.goto("/");
  const browse = page.getByRole("navigation", { name: "Browse" });
  await browse.getByRole("link", { name: "Swim" }).click();
  await expect(page).toHaveURL(/\/swim$/);
  await page.goBack();
  await browse.getByRole("link", { name: "Burnhamthorpe Community Centre" }).click();
  await expect(page).toHaveURL(/\/centres\/burnhamthorpe-community-centre$/);
  await expect(page).toHaveTitle(
    "Burnhamthorpe Community Centre drop-ins and programs · Mississauga Drop-In",
  );
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute(
    "href",
    /\/centres\/burnhamthorpe-community-centre$/,
  );
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    "Burnhamthorpe Community Centre",
  );
  await expect(page.getByRole("link", { name: /1500 Gulleden Drive/ })).toBeVisible(); // the mock's detail
  const cards = page.getByRole("article");
  await expect(cards.first()).toBeVisible();
  // Each card's centre in full: the first line beside its pin (its short form comes after).
  const centres = await cards.evaluateAll(
    (els, pin) =>
      els.map(
        (e) =>
          [...e.querySelectorAll("p")].find((p) =>
            p.querySelector(`:scope > [aria-hidden] path[d="${pin}"]`),
          )?.children[1]?.children[0]?.children[0]?.textContent,
      ),
    PIN_ICON,
  );
  expect(new Set(centres)).toEqual(new Set(["Burnhamthorpe Community Centre"]));
});

test(
  "unknown centre slugs are 404s; the sitemap lists the centre pages",
  ANY_SIZE,
  async ({ page, request }) => {
    for (const url of ["/centres/290", "/centres/nowhere"]) {
      await page.goto(url);
      await expect(page.getByRole("heading", { name: /^404/ }), url).toBeVisible();
      await expect(page.locator('meta[name="robots"]').first()).toHaveAttribute(
        "content",
        /noindex/,
      );
    }
    const sitemap = await (await request.get("/sitemap.xml")).text();
    expect(sitemap).toContain(
      "<loc>https://mississaugadropin.com/centres/churchill-meadows-community-centre</loc>",
    );
  },
);

test(
  "searching starts as soon as typing pauses, with no Search button",
  ANY_SIZE,
  async ({ page }) => {
    await page.goto("/?type=dropin");
    await expect(page.getByRole("button", { name: "Search", exact: true })).toHaveCount(0);
    const box = page.getByRole("searchbox");
    await box.click();
    // When the search is sent, not when its results are in: that depends on the machine.
    const sent = page.waitForRequest(/[?&]q=swim\b/).then(() => Date.now());
    await box.pressSequentially("swim", { delay: 50 });
    const typed = Date.now();

    // Not on every keystroke…
    expect(page.url()).not.toMatch(/[?&]q=/);

    // …but as soon as typing pauses. Other filters are kept.
    expect((await sent) - typed).toBeLessThan(1500);
    await expect(page).toHaveURL(/[?&]q=swim\b/);
    await expect(page).toHaveURL(/[?&]type=dropin\b/);
    await expect(page.getByRole("article").first()).toContainText(/swim/i);
    await expect(box).toBeFocused();
    await expect(box).toHaveValue("swim");
  },
);

test("Enter searches straight away", ANY_SIZE, async ({ page }) => {
  await page.goto("/");
  const box = page.getByRole("searchbox");
  await box.fill("pickleball");
  // When the search is sent, as above.
  const sent = page.waitForRequest(/[?&]q=pickleball\b/).then(() => Date.now());
  const started = Date.now();
  await box.press("Enter");
  expect((await sent) - started).toBeLessThan(1500);
  await expect(page).toHaveURL(/[?&]q=pickleball\b/);

  // Clearing the box shows everything again.
  await box.fill("");
  await box.press("Enter");
  await expect(page).not.toHaveURL(/[?&]q=/);
});

test("the X button clears the search", ANY_SIZE, async ({ page }) => {
  await page.goto("/?type=dropin&q=swim");
  const box = page.getByRole("searchbox");
  await page.getByRole("button", { name: "Clear search" }).click();
  await expect(page).not.toHaveURL(/[?&]q=/);
  await expect(page).toHaveURL(/[?&]type=dropin\b/);
  await expect(box).toHaveValue("");
  await expect(box).not.toBeFocused(); // no keyboard popping up on phones
  await expect(page.getByRole("button", { name: "Clear search" })).toHaveCount(0);
  await expect(page.locator("#q-status")).toHaveText(""); // no "Searching…" for an empty box
});

test(
  "an open session shows spots left, when they were checked, and Enroll now",
  ANY_SIZE,
  async ({ page }) => {
    const cards = await enrollCards(page);
    const first = cards.first();
    // "49 openings" beside the time; when it was checked is in the refresh button's name.
    await expect(first.getByText(/^\d+ openings?$/)).toBeVisible();
    await expect(
      first.getByRole("button", { name: /^Refresh spots left, checked \d{1,2}:\d{2} [AP]M$/ }),
    ).toBeVisible();
    const enroll = first.getByRole("link", { name: /Enroll now/ });
    await expect(enroll).toHaveAttribute(
      "href",
      /^https:\/\/[^/]+\.activecommunities\.com\/.+\/enroll\/\d+/,
    );
    // Opens the City's page in a new tab, so this list stays open.
    await expect(enroll).toHaveAttribute("target", "_blank");
    await expect(enroll).toHaveAttribute("rel", /noopener/);
    await expect(enroll).toHaveAccessibleName(/opens in a new tab/);
  },
);

test("Show more with the keyboard goes to the first new card", ANY_SIZE, async ({ page }) => {
  await page.goto("/");
  await hydrated(page);
  const more = page.getByRole("link", { name: /^Show (more|\d+ more sessions? \S+)$/ }).first();
  // The first card after the link's: everything up to it is on the page already.
  const above = await more.evaluate(
    (link) =>
      [...document.querySelectorAll("main article")].filter(
        (card) => card.compareDocumentPosition(link) & Node.DOCUMENT_POSITION_FOLLOWING,
      ).length,
  );
  await more.focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("article").nth(above).locator("a[href]").first()).toBeFocused();
});

test("moving up the list with Shift+Tab, the day heading doesn't cover the focus", async ({
  page,
}) => {
  await page.goto("/");
  await hydrated(page);
  await page.getByRole("article").nth(12).getByRole("heading").getByRole("link").focus();
  for (let i = 0; i < 14; i++) {
    await page.keyboard.press("Shift+Tab");
    const covered = await page.evaluate(() => {
      const el = document.activeElement!;
      const heading = el.closest("details")?.querySelector("summary");
      if (!heading || !el.closest("article")) return 0;
      return Math.round(heading.getBoundingClientRect().bottom - el.getBoundingClientRect().top);
    });
    expect(covered, `step ${i}`).toBeLessThanOrEqual(0);
  }
});

test("a full session says Full and has no Enroll button", ANY_SIZE, async ({ page }) => {
  const second = (await enrollCards(page)).nth(1);
  await expect(second.getByText("Full", { exact: true })).toBeVisible();
  await expect(second.getByRole("link", { name: /Enroll now/ })).toHaveCount(0);
  await expect(second.getByRole("link", { name: /ActiveMississauga/ })).toHaveCount(0);
});

test("a full session's details lead to other sessions", ANY_SIZE, async ({ page }) => {
  const cards = await enrollCards(page);
  await hydrated(page);
  const others = page.getByRole("dialog").getByRole("link", { name: /^See other .*sessions$/ });
  await cards.first().getByRole("heading").getByRole("link").click();
  await expect(page.getByRole("dialog").getByRole("link", { name: /^Enroll now/ })).toBeVisible();
  await expect(others).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);

  await cards.nth(1).getByRole("heading").getByRole("link").click();
  await others.click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.getByRole("article").first()).toBeVisible();
  await expect(page).not.toHaveURL(/\/activity\//);
});

test("a list of one day ends with a link to the other days", ANY_SIZE, async ({ page }) => {
  await page.goto("/?q=pickleball&time=morning");
  const id = await page.locator("h2[id^=day-]").first().getAttribute("id");
  const day = id!.replace("day-", "");
  await page.goto(`/?q=pickleball&time=morning&from=${day}&to=${day}`);
  await page.getByRole("link", { name: /^See [\d,]+ sessions? on other days$/ }).click();
  await expect(page).toHaveURL(/\/\?q=pickleball&time=morning$/);
  await expect(page.getByRole("link", { name: /on other days$/ })).toHaveCount(0);
});

test("a full session's centre gets the width its button would take", async ({ page }) => {
  const cards = await enrollCards(page);
  const full = cards.nth(1);
  await full.scrollIntoViewIfNeeded();
  await expect(full.getByText("Full", { exact: true })).toBeVisible();
  // The place and the Full pill reach the card's right edge, less its padding.
  const gaps = () =>
    full.evaluate((card) =>
      ["[class*=place]:has([class*=whereText])", "[class*=level]"].map((part) => {
        const right = card.querySelector(part)!.getBoundingClientRect().right;
        return card.getBoundingClientRect().right - right < 20;
      }),
    );
  await expect.poll(gaps).toEqual([true, true]);
});

test("the refresh button fetches a new count", ANY_SIZE, async ({ page }) => {
  const first = (await enrollCards(page)).first();
  const spots = first.getByText(/^\d+ openings?$/);
  await expect(spots).toBeVisible();
  const before = parseInt((await spots.textContent())!, 10);

  const refreshed = page.waitForResponse(
    (r) => r.url().includes("/api/availability") && r.url().includes("fresh=1"),
  );
  await first.getByRole("button", { name: /^Refresh spots left/ }).click();
  expect((await refreshed).status()).toBe(200);
  await expect(spots).not.toHaveText(`${before} ${before === 1 ? "opening" : "openings"}`);
  expect(parseInt((await spots.textContent())!, 10)).toBeLessThan(before);
});

test("Clear filters also drops a date range and centres that came from a link", async ({
  page,
}, testInfo) => {
  await page.goto("/?type=dropin&from=2030-01-01&to=2030-01-31&centre=290&time=morning");
  const sheet = page.getByRole("region", { name: "Filters" });
  if (isPhone(testInfo.project.name)) await page.getByRole("button", { name: /^Filters/ }).click();
  const day = sheet.getByLabel("Day");
  await expect(day.locator('option[value="keep"]')).toHaveCount(1);
  await expect(sheet.getByRole("list", { name: "Chosen centres" })).toBeVisible();

  await sheet.getByRole("button", { name: "Clear filters" }).click();
  await expect(page).not.toHaveURL(/[?&](type|from|to|centre|time)=/);
  await expect(day).toHaveValue("any");
  await expect(day.locator('option[value="keep"]')).toHaveCount(0);
  await expect(sheet.getByRole("list", { name: "Chosen centres" })).toHaveCount(0);
  await expect(sheet.getByRole("checkbox", { name: "Morning" })).not.toBeChecked();
});

test("on phones, swiping down on the filter form at its top closes the sheet; lists inside still scroll", async ({
  page,
}, testInfo) => {
  test.skip(!isPhone(testInfo.project.name), "phone only");
  await page.goto("/");
  await hydrated(page);
  const button = page.getByRole("button", { name: /^Filters/ });
  const sheet = page.getByRole("region", { name: "Filters" });
  await button.click();
  await expect(sheet).toBeVisible();

  // A scrolled centre list: a swipe down in it scrolls the list, the sheet stays.
  await sheet.getByLabel("Community centre").click();
  const list = sheet.getByRole("listbox", { name: "Community centres" });
  await expect(list).toBeVisible();
  await list.evaluate((l) => (l.scrollTop = 120));
  const inList = (await list.boundingBox())!;
  await touchSwipe(page, inList.x + 40, inList.y + 30, 150);
  await expect(sheet).toBeVisible();
  await page.keyboard.press("Escape"); // closes the list only
  await expect(list).toBeHidden();
  await expect(sheet).toBeVisible();

  // The form itself, at its top: the sheet follows the finger and closes.
  const field = (await sheet.getByText("Time of day").boundingBox())!;
  await touchSwipe(page, field.x + 20, field.y + field.height / 2, 150);
  await expect(sheet).toBeHidden();
});

test("on a short phone screen the sheet's ✕ and Show button stay in view as it scrolls", async ({
  page,
}, testInfo) => {
  test.skip(!isPhone(testInfo.project.name), "phone only");
  await page.setViewportSize({ width: 320, height: 480 });
  await page.goto("/?type=enroll&time=morning,evening");
  await hydrated(page);
  await page.getByRole("button", { name: /^Filters/ }).click();
  const sheet = page.getByRole("region", { name: "Filters" });
  const close = sheet.getByRole("button", { name: "Close filters" });
  const show = sheet.getByRole("button", { name: /^Show [\d,]+ sessions?$/ });
  for (const end of [false, true]) {
    if (end) await sheet.evaluate((el) => (el.scrollTop = el.scrollHeight));
    await expect(close).toBeInViewport({ ratio: 1 });
    await expect(show).toBeInViewport({ ratio: 1 });
    await expect(sheet.getByRole("button", { name: "Clear filters" })).toBeInViewport({ ratio: 1 });
  }
  expect(await sheet.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(0);
});

test("keyboard focus stays in the open filter sheet, and returns to its button", async ({
  page,
}, testInfo) => {
  test.skip(!isPhone(testInfo.project.name), "phone only");
  await page.goto("/");
  await hydrated(page);
  const opener = page.getByRole("button", { name: /^Filters/ });
  const sheet = page.getByRole("region", { name: "Filters" });
  await opener.click();
  await expect(sheet).toBeFocused();
  // Once round and more, both ways. Between the last stop and the first is the browser's own bar.
  for (const key of ["Tab", "Shift+Tab"]) {
    for (let i = 0; i < 14; i++) {
      await page.keyboard.press(key);
      const inside = await sheet.evaluate(
        (el) => document.activeElement === document.body || el.contains(document.activeElement),
      );
      expect(inside).toBe(true);
    }
  }
  // The new count is announced from the sheet.
  await sheet.getByRole("checkbox", { name: "Morning" }).check();
  await expect(page).toHaveURL(/time=morning/);
  await expect(sheet.getByRole("status")).toHaveText(/^Found [\d,]+ sessions?$/);

  await page.keyboard.press("Escape");
  await expect(sheet).toBeHidden();
  await expect(opener).toBeFocused();
  await expect(page.locator("[inert]")).toHaveCount(0);

  // Widened into the sidebar layout (a tablet turned): nothing stays out of reach.
  await opener.click();
  await expect(page.locator("header")).toHaveAttribute("inert");
  await page.setViewportSize({ width: 1000, height: 800 });
  await expect(page.locator("[inert]")).toHaveCount(0);
});

test("the filter sheet's Show button counts programs on /registered", async ({
  page,
}, testInfo) => {
  test.skip(!isPhone(testInfo.project.name), "phone only");
  await page.goto("/registered");
  await hydrated(page);
  await page.getByRole("button", { name: /^Filters/ }).click();
  const sheet = page.getByRole("region", { name: "Filters" });
  const show = sheet.getByRole("button", { name: /^Show [\d,]+ programs?$/ });
  // Out of date from the first key of a typed age until its results arrive.
  await sheet.getByLabel("Age", { exact: true }).fill("6");
  await expect(show).toHaveAttribute("data-pending", "true");
  await expect(page).toHaveURL(/[?&]age=6\b/);
  await expect(show).toHaveAttribute("data-pending", "false");
  await show.click();
  await expect(sheet).toBeHidden();
});

test("the desktop sidebar can't be dragged like the phone sheet", async ({ page }, testInfo) => {
  test.skip(isPhone(testInfo.project.name), "desktop only");
  await page.goto("/");
  const sheet = page.getByRole("region", { name: "Filters" });
  const title = (await sheet.getByRole("heading", { name: "Filters" }).boundingBox())!;
  await page.mouse.move(title.x + 5, title.y + 5);
  await page.mouse.down();
  await page.mouse.move(title.x + 5, title.y + 150);
  await expect(sheet).not.toHaveAttribute("style", /translateY/);
  await page.mouse.up();
});

test("filters: bottom sheet on phones, sidebar on desktop", async ({ page }, testInfo) => {
  await page.goto("/");
  const button = page.getByRole("button", { name: /^Filters/ });
  const sheet = page.getByRole("region", { name: "Filters" });

  if (isPhone(testInfo.project.name)) {
    // An icon on the same row as the search box.
    const icon = (await button.boundingBox())!;
    const search = (await page.getByRole("searchbox").boundingBox())!;
    expect(icon.width).toBeLessThanOrEqual(48);
    expect(Math.abs(icon.y - search.y)).toBeLessThan(4);
    expect(icon.x).toBeGreaterThan(search.x + search.width);

    await expect(sheet).toBeHidden();
    await button.click();
    await expect(sheet).toBeVisible();
    await expect(button).toHaveAttribute("aria-expanded", "true");
    // Focus goes to the sheet, not a text field, so the phone keyboard stays down.
    await expect(sheet).toBeFocused();
    await expect(sheet.getByRole("combobox", { name: "Community centre" })).not.toBeFocused();
    await page.keyboard.press("Escape");
    await expect(sheet).toBeHidden();
    await expect(button).toBeFocused();
    // A visible ✕, from the keyboard too.
    await button.click();
    const close = sheet.getByRole("button", { name: "Close filters" });
    expect((await close.boundingBox())!.width).toBeGreaterThanOrEqual(44);
    await close.click();
    await expect(sheet).toBeHidden();
    await expect(button).toBeFocused();
    await button.click();
    await close.press("Enter");
    await expect(sheet).toBeHidden();

    // Tapping outside the sheet closes it.
    await button.click();
    await expect(sheet).toBeVisible();
    await page.mouse.click(180, 60);
    await expect(sheet).toBeHidden();

    // A short pull springs back; a longer swipe down closes it.
    await button.click();
    const title = (await sheet.getByRole("heading", { name: "Filters" }).boundingBox())!;
    const x = title.x + 20;
    const y = title.y + title.height / 2;
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x, y + 30, { steps: 5 });
    await page.mouse.up();
    await expect(sheet).toBeVisible();
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x, y + 150, { steps: 8 });
    await page.mouse.up();
    await expect(sheet).toBeHidden();
    await expect(button).toBeFocused();
    await button.click();
  } else {
    await expect(button).toBeHidden();
    await expect(sheet).toBeVisible();
    await expect(sheet.getByRole("button", { name: "Close filters" })).toBeHidden();
    await expect(sheet.getByRole("button", { name: /^Show .*sessions?$/ })).toHaveCount(0);
  }

  // Each change applies at once, with no submit.
  await sheet.getByRole("checkbox", { name: "Morning" }).check();
  await expect(page).toHaveURL(/[?&]time=morning\b/);
  const day = sheet.getByLabel("Day");
  await expect(day).toHaveValue("any");
  await day.selectOption({ index: 2 });
  await expect(page).toHaveURL(/[?&]day=\d{4}-\d{2}-\d{2}\b/);
  await expect(page).toHaveURL(/[?&]time=morning\b/);
  await expect(page.locator('section[aria-labelledby^="day-"]')).toHaveCount(1); // just that day

  // No submit button with JavaScript on.
  await expect(sheet.getByRole("button", { name: "Show results" })).toHaveCount(0);
  if (isPhone(testInfo.project.name)) {
    // The sheet stays open while you filter. Its button counts the results, as the list
    // does, and closes it to show them.
    await expect(sheet).toBeVisible();
    const summary = (await page.getByText(/^[\d,]+ upcoming sessions?/).textContent())!;
    const [count] = summary.split(" upcoming");
    await sheet.getByRole("button", { name: new RegExp(`^Show ${count} sessions?$`) }).click();
    await expect(sheet).toBeHidden();
    await page.getByRole("button", { name: "Filters (2 on)" }).click();
  }
  await expect(sheet.getByRole("checkbox", { name: "Morning" })).toBeChecked();
  await expect(day).not.toHaveValue("any");

  // Clear filters is a button that resets every field as well as the results.
  const clear = sheet.getByRole("button", { name: "Clear filters" });
  await clear.click();
  await expect(page).not.toHaveURL(/[?&](time|day|centre)=/);
  await expect(sheet.getByRole("checkbox", { name: "Morning" })).not.toBeChecked();
  await expect(day).toHaveValue("any");
  await expect(sheet.getByRole("combobox", { name: "Community centre" })).toHaveValue("");
  await expect(page.locator('section[aria-labelledby^="day-"]').nth(1)).toBeVisible();
  await expect(clear).toBeDisabled(); // nothing left to clear
});

test("time-of-day chips show their hours", async ({ page }, testInfo) => {
  await page.goto("/");
  if (isPhone(testInfo.project.name)) await page.getByRole("button", { name: /^Filters/ }).click();
  const sheet = page.getByRole("region", { name: "Filters" });
  await expect(sheet.getByRole("checkbox", { name: "Morning until 12 PM" })).toBeVisible();
  await expect(sheet.getByRole("checkbox", { name: "Afternoon 12–5 PM" })).toBeVisible();
  await expect(sheet.getByRole("checkbox", { name: "Evening from 5 PM" })).toBeVisible();
});

test("the open centre picker fits inside the filters, with no sideways scroll", async ({
  page,
}, testInfo) => {
  await page.goto("/");
  await hydrated(page); // the picker only opens once the page is interactive
  const sheet = page.getByRole("region", { name: "Filters" });
  if (isPhone(testInfo.project.name)) await page.getByRole("button", { name: /^Filters/ }).click();
  await sheet.getByRole("combobox", { name: "Community centre" }).click();
  const list = sheet.getByRole("listbox", { name: "Community centres" });
  await expect(list).toBeVisible();
  expect(await sheet.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBe(0);
  // Long names wrap inside the list rather than widening it.
  const listBox = (await list.boundingBox())!;
  const sheetBox = (await sheet.boundingBox())!;
  expect(listBox.x + listBox.width).toBeLessThanOrEqual(sheetBox.x + sheetBox.width);
});

test("centre picker: type to filter the list, pick one or more centres", async ({
  page,
}, testInfo) => {
  await page.goto("/");
  await hydrated(page); // the picker only opens once the page is interactive
  const phone = isPhone(testInfo.project.name);
  const sheet = page.getByRole("region", { name: "Filters" });
  if (phone) await page.getByRole("button", { name: /^Filters/ }).click();
  const centre = sheet.getByRole("combobox", { name: "Community centre" });
  const list = sheet.getByRole("listbox", { name: "Community centres" });
  const chips = sheet.getByRole("list", { name: "Chosen centres" });

  // Clicking opens the full list, starting with "All centres"; it's multi-select.
  await centre.click();
  await expect(list).toBeVisible();
  await expect(list).toHaveAttribute("aria-multiselectable", "true");
  await expect(list.getByRole("option").first()).toHaveText("All centres");
  expect(await list.getByRole("option").count()).toBeGreaterThan(10);

  // Typing narrows the list; typing alone doesn't filter the results.
  await centre.pressSequentially("burn");
  await expect(list.getByRole("option")).toHaveText(["Burnhamthorpe Community Centre"]);
  expect(page.url()).not.toMatch(/centre=/);

  // Picking ticks it, applies at once, and keeps the list open for more.
  await list.getByRole("option", { name: "Burnhamthorpe Community Centre" }).click();
  await expect(page).toHaveURL(/[?&]centre=290\b/);
  await expect(list).toBeVisible();
  await expect(centre).toHaveValue("");
  await expect(chips.getByRole("button")).toHaveText(["Burnhamthorpe Community Centre ✕"]);

  // A second centre, by keyboard.
  await centre.pressSequentially("meadowvale c");
  await centre.press("Enter");
  await expect(page).toHaveURL(/[?&]centre=119%2C290\b|[?&]centre=290%2C119\b/);
  await expect(chips.getByRole("button")).toHaveCount(2);
  // The Filters badge counts each centre.
  if (phone) await expect(page.getByRole("button", { name: "Filters (2 on)" })).toHaveCount(1);
  await centre.press("ArrowDown");
  await expect(list.getByRole("option", { name: "Meadowvale Community Centre" })).toHaveAttribute(
    "aria-selected",
    "true",
  );

  // A tap outside with the list open closes only the list.
  await page.mouse.click(phone ? 180 : 1200, phone ? 60 : 80);
  await expect(list).toBeHidden();
  await expect(sheet).toBeVisible();

  // Escape closes the list, not the sheet.
  await centre.click();
  await expect(list).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(list).toBeHidden();
  await expect(sheet).toBeVisible();

  // Removing a chip drops that centre.
  await chips.getByRole("button", { name: "Remove Burnhamthorpe Community Centre" }).click();
  await expect(page).toHaveURL(/[?&]centre=119\b/);
  await expect(chips.getByRole("button")).toHaveCount(1);

  // Clear filters empties it.
  await sheet.getByRole("button", { name: "Clear filters" }).click();
  await expect(page).not.toHaveURL(/centre=/);
  await expect(chips).toHaveCount(0);
  await expect(centre).toHaveAttribute("placeholder", "All centres");
});

test("a card's centre is plain text; the popup's More at link goes to the centre's sessions", async ({
  page,
}) => {
  await page.goto("/?type=enroll&q=pickle");
  await hydrated(page);
  const card = page.getByRole("article").first();
  // It used to add the centre to the filter, which only a hover tooltip said.
  await expect(card.getByText("Burnhamthorpe Community Centre", { exact: true })).toBeVisible();
  await expect(card.getByRole("link", { name: /Community Centre/ })).toHaveCount(0);
  await card.getByRole("heading").getByRole("link").click();
  const more = page.getByRole("dialog").getByRole("link", { name: /^More at Burnhamthorpe/ });
  await expect(more).toHaveAttribute("href", /\/centres\/burnhamthorpe-community-centre$/);
  // Its icon has as much room beside it as above it, not pushed against the pill's edge.
  const room = await more.evaluate((pill) => {
    const icon = pill.firstElementChild!.getBoundingClientRect();
    const box = pill.getBoundingClientRect();
    return { left: icon.left - box.left, top: icon.top - box.top };
  });
  expect(room.left).toBeCloseTo(room.top, 0);
});

test(
  "there is no week view or nav tabs; centre pages go by name, not id",
  ANY_SIZE,
  async ({ page }) => {
    await page.goto("/");
    await expect(page.getByRole("navigation", { name: "Main" })).toHaveCount(0);
    // /calendar and /centres: see the activity slug test.
    expect((await page.goto("/centres/290"))?.status()).toBe(404);
  },
);

test("the footer links to GitHub issues in a new tab", ANY_SIZE, async ({ page }) => {
  await page.goto("/");
  const link = page.getByRole("contentinfo").getByRole("link", { name: /Report a problem/ });
  await expect(link).toHaveAttribute(
    "href",
    "https://github.com/shivam183/mississauga-drop-in/issues/new/choose",
  );
  await expect(link).toHaveAttribute("target", "_blank");
});

test("the GitHub icon links to the repo in a new tab", async ({ page }) => {
  await page.goto("/");
  const link = page.getByRole("banner").getByRole("link", { name: /Source code on GitHub/ });
  await expect(link).toBeVisible();
  await expect(link).toHaveAttribute("href", "https://github.com/shivam183/mississauga-drop-in");
  await expect(link).toHaveAttribute("target", "_blank");
  await expect(link).toHaveAttribute("title", "Source code on GitHub");
  // Level with the site name.
  const header = (await page.getByRole("link", { name: "Mississauga Drop-In" }).boundingBox())!;
  const box = (await link.boundingBox())!;
  expect(Math.abs(box.y + box.height / 2 - (header.y + header.height / 2))).toBeLessThan(4);

  // It's the only GitHub link; the footer no longer repeats it.
  await expect(page.getByRole("link", { name: /GitHub/ })).toHaveCount(1);
});

test("the coffee icon sits top right, after the GitHub icon, and opens Buy Me a Coffee", async ({
  page,
}) => {
  await page.goto("/");
  const coffee = page.getByRole("banner").getByRole("link", { name: /buy me a coffee/i });
  await expect(coffee).toHaveAttribute("href", "https://buymeacoffee.com/shivam183");
  await expect(coffee).toHaveAttribute("target", "_blank");
  await expect(coffee).toHaveAttribute("title", "Buy me a coffee");
  const github = page.getByRole("banner").getByRole("link", { name: /Source code on GitHub/ });
  const c = (await coffee.boundingBox())!;
  const g = (await github.boundingBox())!;
  // Top right of the header's content (which is centred on wide screens).
  const content = (await page.locator(".site-header-inner").boundingBox())!;
  expect(c.x + c.width).toBeGreaterThan(content.x + content.width - 40);
  expect(g.x + g.width).toBeLessThanOrEqual(c.x + 1);
  expect(Math.abs(c.y - g.y)).toBeLessThan(2);
});

test("Back to top shows once you scroll into the list and takes you to the top", async ({
  page,
}) => {
  await page.goto("/");
  const button = page.getByRole("button", { name: "Back to top" });
  await expect(button).toBeHidden();
  await page.getByRole("navigation", { name: "Browse" }).scrollIntoViewIfNeeded();
  await button.click();
  await expect.poll(() => page.evaluate(() => scrollY)).toBe(0);
  await expect(button).toBeHidden();
  await expect(page.locator("main")).toBeFocused();
});

test("on phones the coffee bubble doesn't cover the page title @any-size", async ({ page }) => {
  for (const width of [320, 390, 480]) {
    await page.setViewportSize({ width, height: 700 });
    await page.goto("/");
    const bubble = page.locator(".coffee-nudge");
    await expect(bubble).not.toBeEmpty();
    // Held at full size: it grows in and shrinks away.
    await page.addStyleTag({ content: ".coffee-nudge { animation: none !important }" });
    const box = (await bubble.boundingBox())!;
    const title = (await page.getByRole("heading", { level: 1 }).boundingBox())!;
    expect(box.y + box.height, `${width}px`).toBeLessThanOrEqual(title.y);
  }
});

test("the chip row leaves room for a chip's focus ring", async ({ page }) => {
  await page.goto("/");
  const chips = page.getByRole("navigation", { name: "Activity" });
  const row = (await chips.boundingBox())!;
  const chip = (await chips.getByRole("link").first().boundingBox())!;
  // The ring is 3px, 2px out from the chip (:focus-visible in globals.css).
  expect(chip.y - row.y).toBeGreaterThanOrEqual(5);
  expect(
    chip.x - row.x >= 5 ||
      (await chips.evaluate((el) => getComputedStyle(el).overflowX === "visible")),
  ).toBe(true);
});

test("the coffee bubble shows after load and goes at the first scroll", async ({ page }) => {
  await page.goto("/");
  const bubble = page.locator(".coffee-nudge");
  await expect(bubble).toBeVisible();
  await page.mouse.wheel(0, 200);
  await expect(bubble).toBeHidden();
});

test(
  "links to other sites open in a new tab; links within the app don't",
  ANY_SIZE,
  async ({ page }) => {
    await page.goto("/?type=enroll");
    await expect(page.getByRole("link", { name: /Enroll now/ }).first()).toBeVisible();
    const links = await page.locator("a[href]").evaluateAll((anchors) =>
      anchors.map((a) => ({
        external: new URL((a as HTMLAnchorElement).href).host !== location.host,
        target: a.getAttribute("target"),
        rel: a.getAttribute("rel") ?? "",
        text: a.textContent?.trim().slice(0, 40),
      })),
    );
    const external = links.filter((l) => l.external);
    expect(external.length).toBeGreaterThan(3);
    for (const link of external) {
      expect(link.target, `"${link.text}" should open a new tab`).toBe("_blank");
      expect(link.rel).toContain("noopener");
    }
    for (const link of links.filter((l) => !l.external)) {
      expect(link.target, `"${link.text}" should stay in this tab`).toBeNull();
    }
  },
);

test("full enroll cards are faded; open ones are plain (the spots pill says it)", async ({
  page,
}) => {
  const cards = await enrollCards(page);
  const [open, full] = [cards.nth(0), cards.nth(1)];
  await expect(open.getByText(/^\d+ openings?$/)).toBeVisible();
  // Spots load as a card nears the screen; on a phone (with Linux's wider fonts in CI) the
  // second card can start too far down for that.
  await full.scrollIntoViewIfNeeded();
  await expect(full.getByText("Full", { exact: true })).toBeVisible();

  const look = (card: typeof open) =>
    card.evaluate((el) => {
      const style = getComputedStyle(el);
      const css = (name: string) =>
        getComputedStyle(document.documentElement).getPropertyValue(name).trim();
      const rgb = (color: string) => {
        const probe = document.createElement("i");
        probe.style.color = color;
        document.body.append(probe);
        const value = getComputedStyle(probe).color;
        probe.remove();
        return value;
      };
      return {
        shadow: style.boxShadow,
        background: style.backgroundColor,
        open: rgb(css("--open")),
        surface: rgb(css("--surface")),
        timeColor: getComputedStyle(el.querySelector("time")!).color,
        muted: rgb(css("--muted")),
      };
    });

  // No coloured stripe down the edge (an inset shadow): the green pill beside the time
  // carries it. Open cards are lifted with a soft outer shadow; full ones sit flat.
  const openLook = await look(open);
  expect(openLook.shadow).not.toBe("none");
  expect(openLook.shadow).not.toContain("inset");
  expect(openLook.background).not.toBe(openLook.surface);

  // The shadow fades out once the card is known to be full, so wait for that.
  await expect(full).toHaveCSS("box-shadow", "none");
  const fullLook = await look(full);
  expect(fullLook.background).toBe(fullLook.surface);
  expect(fullLook.timeColor).toBe(fullLook.muted);

  // Drop-in cards stay plain, with no pill saying Drop-in: they all are.
  await page.goto("/?type=dropin");
  const dropIn = page.getByRole("article").first();
  expect((await look(dropIn)).shadow).not.toContain("inset");
  await expect(dropIn.getByText("Drop-in", { exact: true })).toHaveCount(0);
});

test("security headers are set, and the CSP doesn't break the page", ANY_SIZE, async ({ page }) => {
  const errors: string[] = [];
  page.on("console", (msg) => {
    if (msg.type() === "error" && /Content Security Policy|CSP/i.test(msg.text())) {
      errors.push(msg.text());
    }
  });
  const response = await page.goto("/?type=enroll");
  const headers = response!.headers();
  expect(headers["content-security-policy"]).toContain("frame-ancestors 'none'");
  expect(headers["content-security-policy"]).toContain("connect-src 'self'");
  // Cloudflare Web Analytics, which Cloudflare adds to the live pages.
  expect(headers["content-security-policy"]).toMatch(
    /script-src [^;]*https:\/\/static\.cloudflareinsights\.com/,
  );
  expect(headers["x-content-type-options"]).toBe("nosniff");
  expect(headers["referrer-policy"]).toBe("strict-origin-when-cross-origin");
  expect(headers["permissions-policy"]).toContain("geolocation=()");
  expect(headers["x-powered-by"]).toBeUndefined();

  // The app still works under the policy: it hydrates and loads spots.
  await expect(
    page
      .getByRole("article")
      .first()
      .getByText(/^\d+ openings?$|^Full$/),
  ).toBeVisible();
  expect(errors).toEqual([]);
});

test("tapping anywhere on a card opens its details; its own links still work", async ({
  page,
  context,
}) => {
  // Don't load the City's real pages in the new tabs.
  await context.route("https://*.activecommunities.com/**", (route) =>
    route.fulfill({ body: "City page" }),
  );
  await page.goto("/?type=enroll");
  await hydrated(page);
  const card = page.getByRole("article").first();
  await expect(card.getByRole("link", { name: /Enroll now/ })).toBeVisible();

  // Tapping a plain part of the card (beside the time) opens the details popup, in this tab.
  const box = (await card.locator("time").boundingBox())!;
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  await expect(page.getByRole("dialog")).toBeVisible();
  await expect(page).toHaveURL(/\/activity\/\d+\?session=e\d+-\d{12}$/);
  await page.goBack();
  await expect(page.getByRole("dialog")).toHaveCount(0);

  // Enroll now opens the enroll page in a new tab, not the details.
  const [enroll] = await Promise.all([
    context.waitForEvent("page"),
    card.getByRole("link", { name: /Enroll now/ }).click(),
  ]);
  expect(enroll.url()).toContain("/enroll/");
  await enroll.close();
  await expect(page.getByRole("dialog")).toHaveCount(0);

  // The centre name is part of the card too: a tap there opens the details (the card-wide
  // link is on top of it, so tap the spot, as for the time).
  const centre = (await card.getByText(/Community Centre$/).boundingBox())!;
  await page.mouse.click(centre.x + centre.width / 2, centre.y + centre.height / 2);
  await expect(page.getByRole("dialog")).toBeVisible();
  expect(context.pages()).toHaveLength(1);
});

/**
 * Waits for hydration, so taps are handled by the app: the filter form's Clear filters
 * is a button only then (a plain link without JavaScript), on every list page.
 */
async function hydrated(page: Page) {
  await expect(
    page.getByRole("button", { name: "Clear filters", includeHidden: true }).first(),
  ).toBeAttached();
  // And the cards have risen into place (about 0.65s from load). A click on a card that's
  // still moving makes Playwright scroll the page to retry, so the list "returned" to the
  // wrong place; a real tap doesn't scroll.
  await page.waitForFunction(
    () =>
      !document
        .getAnimations()
        .some(
          (a) =>
            String((a as CSSAnimation).animationName).includes("card-in") &&
            a.playState === "running",
        ),
  );
}

test.describe("details popup", () => {
  async function openFirst(page: Page, url = "/") {
    await page.goto(url);
    await hydrated(page);
    const title = page.getByRole("article").first().getByRole("heading").getByRole("link");
    const name = (await title.textContent())!.trim();
    await title.click();
    const dialog = page.getByRole("dialog");
    await expect(dialog.getByText("About", { exact: true })).toBeVisible();
    return { dialog, name, title };
  }

  test("Add to calendar gives this session as an .ics file", async ({ page, request }) => {
    const { dialog } = await openFirst(page);
    const add = dialog.getByRole("link", { name: "Add to calendar" });
    const href = (await add.getAttribute("href"))!;
    expect(href).toMatch(/^\/activity\/\d+\/calendar\?session=[de]\d+-\d{12}$/);
    const response = await request.get(href);
    expect(response.headers()["content-type"]).toMatch(/^text\/calendar/);
    expect(response.headers()["content-disposition"]).toMatch(/^attachment; filename=".+\.ics"$/);
    const ics = await response.text();
    expect(ics).toMatch(/^BEGIN:VCALENDAR\r\n/);
    expect(ics).toContain("DTSTART;TZID=America/Toronto:");
    // A single session doesn't repeat.
    expect(ics).not.toContain("RRULE:FREQ=WEEKLY");
    expect(ics.replace(/\r\n /g, "")).toContain(`UID:${href.split("session=")[1]}@`);
    // A session that isn't upcoming isn't found.
    expect(
      (await request.get(href.replace(/session=.*/, "session=e1-200001010000"))).status(),
    ).toBe(404);
  });

  test("shows what the program is and where, with directions", async ({ page }) => {
    const { dialog } = await openFirst(page);
    await expect(dialog).toHaveAccessibleName(/\S/);
    await expect(dialog.getByText(/Ages \d+/)).toBeVisible();
    await expect(dialog.getByText("Good to know", { exact: true })).toBeVisible();
    // No separate Where section: the centre is in the card, with Directions and Call beside it.
    await expect(dialog.getByRole("heading", { name: "Where" })).toHaveCount(0);
    await expect(dialog.getByRole("button", { name: /^Directions to / })).toBeVisible();
    await expect(dialog.getByRole("link", { name: /^Call / })).toHaveAttribute("href", /^tel:/);
    await expect(dialog.getByRole("link", { name: /View on ActiveMississauga/ })).toBeVisible();
    // The list behind doesn't scroll while it's open.
    expect(await page.evaluate(() => getComputedStyle(document.documentElement).overflow)).toBe(
      "hidden",
    );
  });

  test("Esc, the ✕ and Back each close it and keep the list's place", async ({ page }) => {
    await page.goto("/");
    await hydrated(page);
    await page.evaluate(() => window.scrollTo(0, 300));
    for (const close of ["Escape", "button", "back"] as const) {
      // Mouse off the cards, and let them settle, before the click (desktop: cards lift on
      // hover). After a close the mouse is still on the card, so it was lifting as the next
      // click was aimed; Playwright missed, and scrolled the page to retry, so the list
      // "returned" to the wrong place. A real mouse doesn't scroll.
      await page.mouse.move(0, 0);
      await page.waitForFunction(
        () => !document.getAnimations().some((a) => a instanceof CSSTransition),
      );
      await page.getByRole("article").nth(2).getByRole("heading").getByRole("link").click();
      const dialog = page.getByRole("dialog");
      await expect(dialog.getByText("About", { exact: true })).toBeVisible();
      if (close === "Escape") await page.keyboard.press("Escape");
      else if (close === "button") await dialog.getByRole("button", { name: "Close" }).click();
      else await page.goBack();
      await expect(dialog).toHaveCount(0);
      await expect(page).toHaveURL(/\/$/);
      expect(await page.evaluate(() => Math.round(window.scrollY)), close).toBe(300);
    }
  });

  test("opens at once with what the card already shows, before the details arrive", async ({
    page,
  }) => {
    await page.goto("/");
    await hydrated(page);
    const card = page.getByRole("article").first();
    const title = card.getByRole("heading").getByRole("link");
    const name = (await title.textContent())!.trim();
    // Hold the server's answer back until released.
    let release = () => {};
    const held = new Promise<void>((resolve) => (release = resolve));
    await page.route("**/activity/**", async (route) => {
      await held;
      await route.continue();
    });
    await title.click();
    const dialog = page.getByRole("dialog");
    await expect(dialog.getByRole("heading", { name })).toBeVisible();
    // The card's "Today · 3:30 PM – 5:00 PM" as the box lays it out: the day, then the time.
    await expect(dialog.getByText(/^(Today|Tomorrow|\w{3} \w{3} \d+)$/)).toBeVisible();
    await expect(dialog.getByText(/^\d{1,2}:\d{2} [AP]M – \d{1,2}:\d{2} [AP]M$/)).toBeVisible();
    await expect(dialog.getByText("About", { exact: true })).toHaveCount(0);
    release();
    await expect(dialog.getByText("About", { exact: true })).toBeVisible();
  });

  test("Directions offers each maps app and lists the last one used first", async ({
    page,
    context,
  }) => {
    const { dialog } = await openFirst(page);
    const directions = dialog.getByRole("button", { name: /^Directions to / });
    const apps = dialog.locator("[popover]").getByRole("link");
    await directions.click();
    // Measured once it has grown in.
    await dialog
      .locator("[popover]")
      .evaluate((el) => Promise.all(el.getAnimations().map((a) => a.finished)));
    // A dropdown under the button, not a card in the middle of the screen, and all on screen.
    const button = (await directions.boundingBox())!;
    const card = (await dialog.locator("[popover]").boundingBox())!;
    expect(card.y).toBeGreaterThan(button.y + button.height);
    expect(card.y).toBeLessThan(button.y + button.height + 20);
    // Right-aligned with the button, unless that would push it off the left (phones: Directions is leftmost).
    const rightAligned = button.x + button.width - card.width >= 16;
    if (rightAligned) {
      expect(Math.abs(card.x + card.width - (button.x + button.width))).toBeLessThan(2);
    } else {
      expect(Math.abs(card.x - 16)).toBeLessThan(2);
    }
    await expect(apps).toHaveText(
      ["Google Maps", "Apple Maps", "Waze"].map((a) => `${a} (opens in a new tab)`),
    );
    // By name and address (Waze by coordinates), so each app finds the centre itself.
    const place = /Centre%2C%20\d+%20[^&]*Mississauga/;
    await expect(apps.nth(0)).toHaveAttribute(
      "href",
      /^https:\/\/www\.google\.com\/maps\/dir\/\?api=1&destination=/,
    );
    await expect(apps.nth(0)).toHaveAttribute("href", place);
    await expect(apps.nth(1)).toHaveAttribute("href", /^https:\/\/maps\.apple\.com\/\?daddr=/);
    await expect(apps.nth(1)).toHaveAttribute("href", place);
    await expect(apps.nth(2)).toHaveAttribute(
      "href",
      /^https:\/\/waze\.com\/ul\?ll=-?[\d.]+,-?[\d.]+&navigate=yes$/,
    );

    // Picking one closes the card (the app opens in a new tab) and remembers it.
    await context.route(/^https:\/\/waze\.com\//, (route) => route.fulfill({ body: "waze" }));
    const opened = context.waitForEvent("page");
    await apps.nth(2).click();
    await (await opened).close();
    await expect(apps.first()).toBeHidden();
    await expect(dialog).toBeVisible();

    await directions.click();
    await expect(apps.first()).toHaveText(/^WazeLast used/);
    // Esc closes just the card, not the popup.
    await page.keyboard.press("Escape");
    await expect(apps.first()).toBeHidden();
    await expect(dialog).toBeVisible();
  });

  test("on phones, pulling the handle down closes it, and there's no ✕", async ({
    page,
  }, testInfo) => {
    test.skip(!isPhone(testInfo.project.name), "phone only");
    await openFirst(page);
    const handle = page.getByRole("dialog").locator("[class*=grab]");
    const box = (await handle.boundingBox())!;
    const x = box.x + box.width / 2;
    await page.mouse.move(x, box.y + 8);
    await page.mouse.down();
    await page.mouse.move(x, box.y + 60, { steps: 4 });
    await page.mouse.move(x, box.y + 160, { steps: 4 });
    await page.mouse.up();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(page).toHaveURL(/\/$/);

    // Opened again, it's back in place: it once kept the pull's offset, stuck low on the screen.
    await page.getByRole("article").first().getByRole("heading").getByRole("link").click();
    const again = page.getByRole("dialog");
    await expect(again.getByText("About", { exact: true })).toBeVisible();
    await expect(again).not.toHaveAttribute("style", /translateY/);
  });

  test("on phones, the whole head row pulls down too; a tap there doesn't close", async ({
    page,
  }, testInfo) => {
    test.skip(!isPhone(testInfo.project.name), "phone only");
    const { dialog } = await openFirst(page);
    // The Drop-in / Enroll badge, below the handle: where a thumb grabs the sheet.
    const badge = dialog.getByText(/^(Drop-in|Enroll online)$/).first();
    const box = (await badge.boundingBox())!;
    const x = box.x + box.width / 2;
    const y = box.y + box.height / 2;

    await badge.click();
    await expect(dialog).toBeVisible();

    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x, y + 60, { steps: 4 });
    await page.mouse.move(x, y + 160, { steps: 4 });
    await page.mouse.up();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(page).toHaveURL(/\/$/);
  });

  test("on phones, swiping down on the content at its top closes it; scrolled, it scrolls", async ({
    page,
  }, testInfo) => {
    test.skip(!isPhone(testInfo.project.name), "phone only");
    const { dialog } = await openFirst(page);
    const body = dialog.locator("[class*=body]").first();
    const box = (await body.boundingBox())!;
    const swipe = (dy: number) => touchSwipe(page, box.x + box.width / 2, box.y + 40, dy);

    // Scrolled down, a swipe down scrolls back up instead (when the content is long enough).
    if (await body.evaluate((b) => b.scrollHeight > b.clientHeight + 50)) {
      await body.evaluate((b) => (b.scrollTop = 50));
      await swipe(150);
      await expect(dialog).toBeVisible();
      await body.evaluate((b) => (b.scrollTop = 0));
    }

    await swipe(150);
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(page).toHaveURL(/\/$/);
  });

  test("Share in the popup copies a link to these details", async ({ page, context }) => {
    // No share sheet, and a clipboard we can read back (as in the card's Share test).
    await page.addInitScript(() => {
      Object.defineProperty(Navigator.prototype, "share", { value: undefined });
      Object.defineProperty(navigator, "clipboard", {
        value: { writeText: async (t: string) => ((window as { copied?: string }).copied = t) },
      });
    });
    const { dialog } = await openFirst(page);
    const heading = dialog.getByRole("heading", { level: 2 }).first();
    await expect(dialog.getByRole("button", { name: /^Share / })).toHaveAttribute("title", "Share");
    await dialog.getByRole("button", { name: /^Share / }).click();
    await expect(dialog.getByRole("status")).toHaveText("Copied");
    const copied = (await page.evaluate(() => (window as { copied?: string }).copied))!;
    const [first, when, , url] = copied.split("\n");
    // The date, not "Today" or "Tomorrow": the message may be read another day.
    expect(when).toMatch(/^(Sun|Mon|Tue|Wed|Thu|Fri|Sat) [A-Z][a-z]{2} \d{1,2}, /);
    // The accessible name leaves out the activity icon (aria-hidden), as the shared text does.
    await expect(heading).toHaveAccessibleName(first);
    expect(url).toMatch(/\/activity\/\d+\?session=[de]\d+-\d{12}$/);
    // Whoever opens it gets the full details page.
    const shared = await context.newPage();
    await shared.goto(url);
    await expect(shared.getByRole("heading", { level: 1 })).toHaveAccessibleName(first);
  });

  test("a drop-in shows its capacity, not openings", async ({ page }) => {
    const { dialog } = await openFirst(page, "/?type=dropin");
    await expect(dialog.getByText("Capacity 29", { exact: true })).toBeVisible();
    await expect(dialog.getByText(/openings?/)).toHaveCount(0);
  });

  test("an enroll session shows spots and Enroll without scrolling", async ({ page }) => {
    const { dialog } = await openFirst(page, "/?type=enroll");
    // The same pill as the card's: "49 openings ↻", when it was checked in the button's name.
    await expect(dialog.getByText(/^\d+ openings?$/)).toBeVisible();
    await expect(
      dialog.getByRole("button", { name: /^Refresh spots left, checked / }),
    ).toBeVisible();
    const enroll = dialog.getByRole("link", { name: /Enroll now/ });
    await expect(enroll).toBeInViewport();
    await expect(enroll).toHaveAttribute("target", "_blank");
  });

  test("from the keyboard: Enter opens it, focus moves in, and returns on close", async ({
    page,
  }) => {
    await page.goto("/");
    await hydrated(page);
    const title = page.getByRole("article").first().getByRole("heading").getByRole("link");
    await title.focus();
    await page.keyboard.press("Enter");
    const dialog = page.getByRole("dialog");
    await expect(dialog.getByText("About", { exact: true })).toBeVisible();
    expect(await dialog.evaluate((el) => el.contains(document.activeElement))).toBe(true);
    await page.keyboard.press("Escape");
    await expect(dialog).toHaveCount(0);
    await expect(title).toBeFocused();
  });

  test("a refresh keeps the list, with the popup open over it where it was", async ({ page }) => {
    await page.goto("/?type=enroll");
    await hydrated(page);
    await page.evaluate(() => window.scrollTo(0, 200));
    // Loaded: it's the card that keeps its place, so the scroll position moves if these grow.
    const spots = async () => {
      for (const i of [0, 1])
        await expect(page.getByRole("article").nth(i).locator("[class*=placeholder]")).toHaveCount(
          0,
        );
    };
    await spots();
    await page.evaluate(() => window.scrollTo(0, 200));
    await page.getByRole("article").nth(1).getByRole("heading").getByRole("link").click();
    await expect(page.getByRole("dialog").getByText("About", { exact: true })).toBeVisible();
    const url = page.url();

    await page.reload();
    const dialog = page.getByRole("dialog");
    await expect(dialog.getByText("About", { exact: true })).toBeVisible();
    await expect(page).toHaveURL(url);
    await page.keyboard.press("Escape");
    await expect(dialog).toHaveCount(0);
    await expect(page).toHaveURL(/\/\?type=enroll$/);
    await expect(page.getByRole("article").first()).toBeVisible();
    await spots();
    const y = await page.evaluate(() => window.scrollY);
    expect(Math.abs(y - 200)).toBeLessThanOrEqual(2);
  });

  test("a refresh comes back to the tapped card, even as cards above it change height", async ({
    page,
  }) => {
    // Spots that arrive late, so the list is still settling after the refresh.
    await page.route("**/api/availability?*", async (route) => {
      await new Promise((resolve) => setTimeout(resolve, 1500));
      await route.continue();
    });
    await page.goto("/?type=enroll");
    await hydrated(page);
    const card = page.getByRole("article").nth(5);
    await card.scrollIntoViewIfNeeded();
    // It and the card above it have their spots.
    const settled = async () => {
      for (const i of [4, 5])
        await expect(page.getByRole("article").nth(i).locator("[class*=placeholder]")).toHaveCount(
          0,
        );
    };
    for (let i = 0; i <= 5; i++) await page.getByRole("article").nth(i).scrollIntoViewIfNeeded();
    await settled();
    const top = () => card.evaluate((el) => Math.round(el.getBoundingClientRect().top));
    const before = await top();
    await card.getByRole("heading").getByRole("link").click();
    const dialog = page.getByRole("dialog");
    await expect(dialog.getByText("About", { exact: true })).toBeVisible();

    await page.reload();
    await expect(dialog.getByText("About", { exact: true })).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(dialog).toHaveCount(0);
    await settled();
    expect(Math.abs((await top()) - before)).toBeLessThanOrEqual(2);

    // Scrolling away lets go of it.
    await page.mouse.move(page.viewportSize()!.width - 100, 400); // over the list, not the filters
    await page.mouse.wheel(0, -5000);
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(0);
    await page.waitForTimeout(300);
    expect(await page.evaluate(() => window.scrollY)).toBe(0);
  });

  test("a shared link (a new tab) is a full page that isn't indexed, with a link back to the list", async ({
    page,
    context,
  }) => {
    await openFirst(page);
    const shared = await context.newPage(); // its own sessionStorage, like another device
    await shared.goto(page.url());
    await page.close();
    page = shared;
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(/\S/);
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(/\S/);
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", /noindex/);
    await expect(page.getByRole("link", { name: /More at / })).toHaveAttribute(
      "href",
      /^\/centres\/[a-z-]+$/,
    );
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow).toBeLessThanOrEqual(0);
    await expect(page.getByRole("link", { name: /^Close/ })).toHaveCount(0);
    await page.getByRole("link", { name: "All drop-ins" }).click();
    await expect(page).toHaveURL(/\/$/);
    await expect(page.getByRole("article").first()).toBeVisible();
  });

  test("a shared link to a session that's over says it has finished", async ({ page }) => {
    // Gone from the schedule, but the activity still runs: its name, not its next
    // session in place of the shared one, and a search for more of it.
    await page.goto("/");
    const href = await page
      .getByRole("article")
      .first()
      .getByRole("heading")
      .getByRole("link")
      .getAttribute("href");
    const id = href!.match(/^\/activity\/(\d+)/)![1];
    await page.goto(`/activity/${id}?session=d${id}-202001011000`);
    await expect(page.getByRole("status")).toContainText("has finished");
    await expect(page.getByRole("heading", { level: 1 })).not.toHaveText("Session finished");
    await expect(page.getByText("About", { exact: true })).toHaveCount(0);
    // "Find more … sessions": the list, searching for it.
    await page.getByRole("link", { name: /^Find more .+ sessions$/ }).click();
    await expect(page).toHaveURL(/\/\?q=/);
    await expect(page.getByRole("article").first()).toBeVisible();

    // Nothing left of it: a finished page, not the 404.
    await page.goto("/activity/999999999?session=d999999999-202001011000");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Session finished");
    await expect(page.getByRole("status")).toContainText("has finished");
    await expect(page).toHaveTitle(/Session finished/);
    await expect(page.locator('meta[name="robots"]').first()).toHaveAttribute("content", /noindex/);
    await page.getByRole("link", { name: /Find upcoming sessions/ }).click();
    await expect(page).toHaveURL(/\/$/);
  });

  test("an unknown or ended activity shows the not-found page, not indexed", async ({ page }) => {
    // A shared session id for another activity doesn't make it "finished".
    for (const url of [
      "/activity/999999999",
      "/activity/abc",
      "/activity/999999999?session=d1-202001011000",
    ]) {
      await page.goto(url);
      await expect(page.getByRole("heading", { name: /^404/ })).toBeVisible();
      await expect(page.locator('meta[name="robots"]').first()).toHaveAttribute(
        "content",
        /noindex/,
      );
    }
    // Nor does one for another activity, when this one runs: not its first session instead.
    await page.goto("/");
    const href = await page
      .getByRole("article")
      .first()
      .getByRole("heading")
      .getByRole("link")
      .getAttribute("href");
    await page.goto(`${href!.split("?")[0]}?session=d1-202001011000`);
    await expect(page.getByRole("heading", { name: /^404/ })).toBeVisible();
  });
});

test("a day too long for the page says so where its cards stop, and shows more there", async ({
  page,
}) => {
  await page.goto("/?q=marathon");
  await hydrated(page);
  const days = page.locator("details");
  await expect(days.nth(0).getByRole("article")).toHaveCount(30);
  await expect(days.nth(1).getByRole("article")).toHaveCount(3);
  await expect(page.getByText("48 upcoming sessions · showing 33")).toBeVisible();

  // The next cards take the button's place on screen.
  const more = days
    .nth(0)
    .getByRole("link", { name: /^Show 15 more sessions on \w{3} \w{3} \d+$/ });
  await more.scrollIntoViewIfNeeded();
  const before = (await more.boundingBox())!.y;
  await more.click();
  await expect(days.nth(0).getByRole("article")).toHaveCount(45);
  const next = (await days.nth(0).getByRole("article").nth(30).boundingBox())!.y;
  expect(Math.abs(next - before)).toBeLessThan(120);
  await expect(more).toHaveCount(0);

  // The one at the bottom goes on to the days after it.
  await page.goto("/?q=marathon");
  await page.getByRole("link", { name: /^Show more from / }).click();
  await expect(page).toHaveURL(/[?&]collapsed=\d{4}-\d{2}-\d{2}$/);
  await expect(page.getByRole("article")).toHaveCount(3);
});

test.describe("collapsible days", () => {
  const day = (page: Page, n: number) => page.locator("details").nth(n);
  /** Opens the page and waits for hydration (see hydrated). */
  async function open(page: Page) {
    await page.goto("/");
    await hydrated(page);
    // The headings themselves must be hydrated: a tap before then collapses the
    // day natively, without holding the page height, and the page jumps.
    await expect
      .poll(() =>
        page
          .locator("details summary")
          .first()
          .evaluate((el) => Object.keys(el).some((key) => key.startsWith("__reactProps"))),
      )
      .toBe(true);
  }

  test("collapsing a day keeps its heading and refills the page; opening brings it back", async ({
    page,
  }) => {
    await open(page);
    const cards = page.getByRole("article");
    await expect(cards).toHaveCount(30);
    const first = day(page, 0);
    const heading = first.getByRole("heading", { level: 2 });
    const firstCards = await first.getByRole("article").count();
    const days = await page.locator("details").count();

    await first.locator("summary").click();
    await expect(page).toHaveURL(/[?&]collapsed=\d{4}-\d{2}-\d{2}/);
    await expect(first.getByRole("article")).toHaveCount(0);
    await expect(heading).toBeVisible();
    await expect(first.getByRole("status")).toBeHidden();
    // Collapsed days don't use up the page, so later sessions fill it.
    await expect(cards).toHaveCount(30);
    await expect(page.locator("details")).not.toHaveCount(days);

    await first.locator("summary").click();
    await expect(page).not.toHaveURL(/collapsed=/);
    await expect(first.getByRole("article")).toHaveCount(firstCards);
  });

  test("collapsing a day from its stuck heading keeps it at the top, with no jump", async ({
    page,
  }) => {
    await open(page);
    const first = day(page, 0);
    await first.getByRole("article").nth(8).scrollIntoViewIfNeeded();
    await page.mouse.wheel(0, 400);
    const summary = first.locator("summary");
    await expect(summary).toBeInViewport();
    expect(await first.evaluate((d) => d.getBoundingClientRect().top)).toBeLessThan(0);

    // In the same step as the click: a frame later, the wrong part of the page would flash.
    const drift = await summary.evaluate((s: HTMLElement) => {
      const before = s.getBoundingClientRect().top;
      s.click();
      return Math.abs(s.getBoundingClientRect().top - before);
    });
    expect(drift).toBeLessThanOrEqual(2);
    // Right away, before the refill: no jump to the top of the page, the heading
    // sits just under the sticky site header, and the next day's cards are already there.
    const top = await summary.evaluate((s) => s.getBoundingClientRect().top);
    const header = (await page.getByRole("banner").boundingBox())!;
    expect(Math.abs(top - (header.y + header.height))).toBeLessThanOrEqual(2);
    expect(await page.evaluate(() => scrollY)).toBeGreaterThan(100);
    await expect(day(page, 1).getByRole("article").first()).toBeInViewport();

    await expect(page).toHaveURL(/collapsed=/);
    await expect(first.getByRole("article")).toHaveCount(0);
    await expect(summary).toBeInViewport();
  });

  test(
    "Show more keeps collapsed days; a new search opens them all",
    ANY_SIZE,
    async ({ page }) => {
      await open(page);
      await day(page, 0).locator("summary").click();
      await expect(page).toHaveURL(/collapsed=/);
      await page.getByRole("link", { name: "Show more" }).click();
      await expect(page).toHaveURL(/limit=60/);
      await expect(page).toHaveURL(/collapsed=/);
      await expect(day(page, 0)).not.toHaveAttribute("open");

      // Typing a search opens them.
      await page.getByRole("searchbox").fill("lane");
      await page.keyboard.press("Enter");
      await expect(page).toHaveURL(/[?&]q=lane(&|$)/);
      await expect(page).not.toHaveURL(/collapsed=/);
      await expect(page.locator("details:not([open])")).toHaveCount(0);

      // So does a chip.
      await day(page, 0).locator("summary").click();
      await expect(page).toHaveURL(/collapsed=/);
      const chips = page.getByRole("navigation", { name: "Activity" });
      await chips.getByRole("link", { name: "Swim" }).click();
      await expect(page).toHaveURL(/[?&]q=swim\b/);
      await expect(page).not.toHaveURL(/collapsed=/);
      await expect(page.locator("details:not([open])")).toHaveCount(0);
    },
  );

  test("a heading toggles from the keyboard", ANY_SIZE, async ({ page }) => {
    await open(page);
    const summary = day(page, 0).locator("summary");
    await summary.focus();
    await page.keyboard.press("Enter");
    await expect(day(page, 0)).not.toHaveAttribute("open");
    await expect(page).toHaveURL(/collapsed=/);
    await page.keyboard.press("Enter");
    await expect(day(page, 0)).toHaveAttribute("open");
  });
});

// The mock's calendar 2: one library's recorded sessions (tests/fixtures/events.2.json).
test.describe("library programs", () => {
  test("/library lists library programs only, with their own cards, chips and filter", async ({
    page,
  }, testInfo) => {
    await page.goto("/library");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("What’s on at the library");
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", /\/library$/);
    const cards = page.getByRole("article");
    // No type pill: every card here is a library program (the popup says so).
    await expect(cards.first()).toBeVisible();
    await expect(cards.getByText(/^(Library|Drop-in|Enroll online)$/)).toHaveCount(0);
    await expect(cards.first().getByText("Burnhamthorpe Library", { exact: true })).toBeVisible();
    await expect(cards.getByRole("link", { name: /Enroll now/ })).toHaveCount(0);

    // Its own chips, filtering in place.
    const chips = page.getByRole("navigation", { name: "Activity" });
    await chips.getByRole("link", { name: "Storytime" }).click();
    await expect(page).toHaveURL(/\/library\?q=storytime$/);
    await expect(cards.first().getByRole("heading")).toContainText("Storytime");

    // Libraries in the picker, and no Type filter (there's one type here).
    if (isPhone(testInfo.project.name))
      await page.getByRole("button", { name: /^Filters/ }).click();
    const filters = page.getByRole("region", { name: "Filters" });
    await expect(filters.getByLabel("Library")).toBeVisible();
    await expect(filters.getByLabel("Type")).toHaveCount(0);
  });

  test("cards say who a program is for; there's no age filter, and an old ?age= link is ignored", async ({
    page,
  }, testInfo) => {
    await page.goto("/library?q=storytime");
    const cards = page.getByRole("article");
    // Baby Storytime is the City's Preschool group; Family Storytime is Families.
    await expect(cards.getByText("Preschool", { exact: true }).first()).toBeVisible();
    await expect(cards.getByText("Families", { exact: true }).first()).toBeVisible();

    // Most ages would be a guess from the group, so the drop-in and library lists don't filter by age.
    await page.goto("/library?q=storytime&age=30");
    await expect(cards.getByText("Families", { exact: true }).first()).toBeVisible();
    await expect(cards.getByText("Preschool", { exact: true }).first()).toBeVisible();
    await expect(page.getByRole("link", { name: /^Remove Age/ })).toHaveCount(0);
    if (isPhone(testInfo.project.name))
      await page.getByRole("button", { name: /^Filters/ }).click();
    await expect(page.getByRole("region", { name: "Filters" }).getByLabel("Age")).toHaveCount(0);
  });

  test("the drop-in list leaves library programs out", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByRole("article").first()).toBeVisible();
    await expect(page.getByRole("article").getByRole("link", { name: /Library$/ })).toHaveCount(0);
  });

  test("a library card opens its details: upcoming times, no Enroll, More at the library", async ({
    page,
  }) => {
    await page.goto("/library");
    await hydrated(page);
    await page.getByRole("article").first().getByRole("heading").getByRole("link").click();
    const dialog = page.getByRole("dialog");
    await expect(page).toHaveURL(/\/activity\/\d+\?session=l\d+-\d{12}$/);
    await expect(dialog.getByText("Library", { exact: true })).toBeVisible();
    // The header stays on Library under its popup.
    await expect(
      page.getByRole("navigation", { name: "Area" }).getByRole("link", { name: "Library" }),
    ).toHaveAttribute("aria-current", "page");
    await expect(dialog.getByRole("link", { name: /Enroll now/ })).toHaveCount(0);
    await expect(
      dialog.getByRole("link", { name: /More at Burnhamthorpe Library/ }),
    ).toHaveAttribute("href", "/library?centre=291");
  });

  test("on a 320px phone the three tabs and both icons fit one row", async ({ page }, testInfo) => {
    test.skip(!isPhone(testInfo.project.name), "phone only");
    await page.setViewportSize({ width: 320, height: 640 });
    await page.goto("/library");
    const area = page.getByRole("navigation", { name: "Area" });
    // The toggle streams in after the static shell; measure the real one.
    await expect(area.getByRole("link", { name: "Library" })).toHaveAttribute(
      "aria-current",
      "page",
    );
    const toggle = (await area.boundingBox())!;
    const coffee = (await page.getByRole("link", { name: /Buy me a coffee/ }).boundingBox())!;
    expect(Math.abs(toggle.y + toggle.height / 2 - (coffee.y + coffee.height / 2))).toBeLessThan(4);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      320,
    );
  });
});

// The mock's recorded "swim" search: #0 open with 12 spots, #1 full, #2 opening tomorrow (see mock-activenet.mjs).
test.describe("registered programs", () => {
  test("the header toggle switches between Drop-in and Registered", async ({ page }) => {
    await page.goto("/");
    const toggle = page.getByRole("navigation", { name: "Area" });
    await expect(toggle.getByRole("link", { name: "Drop-in" })).toHaveAttribute(
      "aria-current",
      "page",
    );
    await toggle.getByRole("link", { name: "Registered" }).click();
    await expect(page).toHaveURL(/\/registered$/);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(
      "Find your next registered program",
    );
    await expect(toggle.getByRole("link", { name: "Registered" })).toHaveAttribute(
      "aria-current",
      "page",
    );
    await toggle.getByRole("link", { name: "Library" }).click();
    await expect(page).toHaveURL(/\/library$/);
    await expect(toggle.getByRole("link", { name: "Library" })).toHaveAttribute(
      "aria-current",
      "page",
    );
    await toggle.getByRole("link", { name: "Drop-in" }).click();
    await expect(page).toHaveURL(/:\d+\/$/);
    await expect(toggle.getByRole("link", { name: "Drop-in" })).toHaveAttribute(
      "aria-current",
      "page",
    );
  });

  test("a sideways swipe on phones moves between the tabs", async ({ page }, testInfo) => {
    test.skip(!isPhone(testInfo.project.name), "phone only");
    await page.goto("/");
    await hydrated(page);
    const touch = (type: "touchstart" | "touchmove" | "touchend", x: number, y = 400) =>
      page.evaluate(
        ([type, x, y]) => {
          const target = document.querySelector("h1")!;
          const point = new Touch({ identifier: 1, target, clientX: +x, clientY: +y });
          const down = type === "touchend" ? [] : [point];
          target.dispatchEvent(
            new TouchEvent(type as string, {
              bubbles: true,
              touches: down,
              changedTouches: [point],
            }),
          );
        },
        [type, x, y] as const,
      );
    const swipe = async (fromX: number, toX: number, toY = 400) => {
      await touch("touchstart", fromX);
      await touch("touchend", toX, toY);
    };
    const toggle = page.getByRole("navigation", { name: "Area" });
    const pillLeft = () =>
      toggle.evaluate((nav) => parseFloat(nav.style.getPropertyValue("--pill-left")));
    const tabLeft = (name: string) =>
      toggle.getByRole("link", { name }).evaluate((a) => (a as HTMLElement).offsetLeft);

    // The pill follows the finger, partway to Registered, before it lifts.
    const [dropIn, registered] = [await tabLeft("Drop-in"), await tabLeft("Registered")];
    await touch("touchstart", 300);
    await touch("touchmove", 220);
    await expect.poll(pillLeft).toBeGreaterThan(dropIn);
    expect(await pillLeft()).toBeLessThan(registered);
    await touch("touchend", 100); // left: the next tab
    await expect(page).toHaveURL(/\/registered$/);
    await hydrated(page);
    // Neither moves to Drop-in; if one did, the swipe after would land on Registered, not Library.
    await swipe(100, 120); // too short
    await swipe(100, 250, 700); // mostly down: a scroll
    await swipe(300, 100);
    await expect(page).toHaveURL(/\/library$/);
    await hydrated(page);
    await swipe(100, 300); // right: the tab before
    await expect(page).toHaveURL(/\/registered$/);
  });

  test("the header shows the page's tab after Back, or a link to a list left by its tab", async ({
    page,
  }) => {
    const tabs = page.getByRole("navigation", { name: "Area" });
    const current = tabs.locator('[aria-current="page"]');
    await page.goto("/library");
    await hydrated(page);
    await tabs.getByRole("link", { name: "Drop-in" }).click();
    await expect(page).toHaveURL(/\/$/);
    await expect(current).toHaveText("Drop-in");
    await page.goBack();
    await expect(page).toHaveURL(/\/library$/);
    await expect(current).toHaveText("Library");

    await tabs.getByRole("link", { name: "Drop-in" }).click();
    await expect(page).toHaveURL(/\/$/);
    await hydrated(page);
    await page.getByRole("searchbox").fill("storytime");
    await page.getByRole("main").getByRole("link", { name: "See library sessions" }).click();
    await expect(page).toHaveURL(/\/library\?q=storytime$/);
    await expect(current).toHaveText("Library");
  });

  test("on phones the header stays one row", async ({ page }, testInfo) => {
    test.skip(!isPhone(testInfo.project.name), "phone only");
    await page.goto("/registered");
    await hydrated(page); // the tabs are swapped in as the page streams
    const toggle = (await page.getByRole("navigation", { name: "Area" }).boundingBox())!;
    const coffee = (await page.getByRole("link", { name: /Buy me a coffee/ }).boundingBox())!;
    expect(Math.abs(toggle.y + toggle.height / 2 - (coffee.y + coffee.height / 2))).toBeLessThan(4);
  });

  test("cards are compact: time with spots and ages, dates, name, no price or Share, Enroll at the bottom", async ({
    page,
  }, testInfo) => {
    await page.goto("/registered");
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", /\/registered$/);
    const cards = page.getByRole("article");
    const open = cards.nth(0);
    await expect(open.getByText("Sat 8:30 AM – 9:00 AM", { exact: true })).toBeVisible();
    await expect(open.getByText("Sep 26 – Dec 12", { exact: true })).toBeVisible();
    await expect(open.getByText(/\$\d/)).toHaveCount(0); // the price varies, so it is only in the popup
    // No Share (the popup has it); spots beside the days, ages right under the spots
    // (before them in the row a wide card is).
    await expect(open.getByRole("button", { name: /^Share / })).toHaveCount(0);
    const pill = open.getByText("12 openings", { exact: true });
    await expect(pill).toBeVisible();
    const top = (await open.getByText("Sat", { exact: true }).boundingBox())!;
    const spotsBox = (await pill.boundingBox())!;
    expect(Math.abs(spotsBox.y - top.y)).toBeLessThan(8);
    const agesBox = (await open.getByText(/^Ages /).boundingBox())!;
    const phone = isPhone(testInfo.project.name);
    if (phone) {
      expect(agesBox.y).toBeGreaterThan(spotsBox.y + spotsBox.height - 1);
      expect(Math.abs(agesBox.x + agesBox.width - (spotsBox.x + spotsBox.width))).toBeLessThan(16);
    } else {
      expect(agesBox.x + agesBox.width).toBeLessThan(spotsBox.x);
    }
    await expect(open.getByRole("heading", { level: 3 })).not.toContainText(/Ages /);
    const enroll = open.getByRole("link", { name: /Enroll now/ });
    await expect(enroll).toHaveAttribute("href", /\/activity\/search\/enroll\/158821\b/);
    // At the bottom of the card: full width on a phone, at the right on a wide card.
    const [card, button] = [(await open.boundingBox())!, (await enroll.boundingBox())!];
    expect(card.y + card.height - (button.y + button.height)).toBeLessThan(24);
    if (phone) expect(button.width).toBeGreaterThan(card.width - 48);
    else expect(button.x).toBeGreaterThan(card.x + card.width / 2);
    await expect(cards.nth(1).getByText("Full", { exact: true })).toBeVisible();
    await expect(cards.nth(1).getByRole("link", { name: /Enroll/ })).toHaveCount(0);
    await expect(cards.nth(2).getByText(/^Opens /)).toBeVisible();
    await expect(cards.nth(2).getByText(/^\d+ openings?$/)).toBeVisible();
    // Beside it, Remind me: a calendar event when registration opens, with an alert.
    const remind = cards.nth(2).getByRole("link", { name: /^Remind me when enrollment opens/ });
    const href = (await remind.getAttribute("href"))!;
    expect(href).toMatch(/^\/registered\/\d+\/reminder$/);
    const ics = await (await page.request.get(href)).text();
    expect(ics).toContain("SUMMARY:Registration opens: ");
    expect(ics).toContain("TRIGGER:-PT10M");
    // Open and full programs have no reminder.
    await expect(cards.nth(0).getByRole("link", { name: /^Remind me/ })).toHaveCount(0);
  });

  test("a search stays on /registered", ANY_SIZE, async ({ page }) => {
    await page.goto("/registered");
    await page.waitForLoadState("networkidle");
    await page.getByRole("searchbox").fill("private");
    await page.getByRole("searchbox").press("Enter");
    await expect(page).toHaveURL(/\/registered\?q=private$/);
    const cards = page.getByRole("article");
    await expect(cards).toHaveCount(3);
    for (const label of await cards.evaluateAll((els) => els.map((e) => e.ariaLabel ?? ""))) {
      expect(label).toBe("Private Lessons Swimming");
    }
  });

  test("a chip puts its word in the box, like Drop-in's; later filters keep it; one at a time", async ({
    page,
  }, testInfo) => {
    await page.goto("/registered");
    const chips = page.getByRole("navigation", { name: "Program type" });
    const box = page.getByRole("searchbox");
    // Arts is a City category: its word in the box searches that category (chipSearch).
    await chips.getByRole("link", { name: "Arts" }).click();
    await expect(page).toHaveURL(/\/registered\?q=arts$/);
    await expect(box).toHaveValue("arts");
    await expect(chips.getByRole("link", { name: "Arts" })).toHaveAttribute("aria-current", "page");
    // No Category menu (chips and search cover it); the form keeps the chip's word.
    if (isPhone(testInfo.project.name))
      await page.getByRole("button", { name: /^Filters/ }).click();
    const filters = page.getByRole("region", { name: "Filters" });
    await expect(filters.getByLabel("Category")).toHaveCount(0);
    await filters.getByLabel("Has open spots").check();
    await expect(page).toHaveURL(/[?&]q=arts\b/);
    await expect(page).toHaveURL(/[?&]open=1\b/);
    // Clear filters keeps the chip, like the drop-in page.
    await filters.getByRole("button", { name: "Clear filters" }).click();
    await expect(page).toHaveURL(/\/registered\?q=arts$/);
    await expect(chips.getByRole("link", { name: "Arts" })).toHaveAttribute("aria-current", "page");
    // An old category link still lights its chip; another chip replaces it.
    await page.goto("/registered?cat=47");
    await expect(chips.getByRole("link", { name: "Arts" })).toHaveAttribute("aria-current", "page");
    await chips.getByRole("link", { name: "Camps" }).click();
    await expect(page).toHaveURL(/\/registered\?q=camp$/);
    await expect(box).toHaveValue("camp");
    // A chip starts fresh: its word replaces a typed one ("swim" + Sports found nothing).
    await page.goto("/registered?q=swim");
    await chips.getByRole("link", { name: "Arts" }).click();
    await expect(page).toHaveURL(/\/registered\?q=arts$/);
    await expect(box).toHaveValue("arts");
    // Also when the chip is tapped before the typed word's search has run.
    await page.goto("/registered");
    await box.fill("tennis");
    await chips.getByRole("link", { name: "Arts" }).click();
    await expect(page).toHaveURL(/\/registered\?q=arts$/);
    await expect(box).toHaveValue("arts");
    // Past the box's 300ms search delay (SEARCH_DELAY_MS): the typed search must not come back.
    await page.waitForTimeout(600);
    await expect(page).toHaveURL(/\/registered\?q=arts$/);
  });

  test("the age stepper searches once taps pause, and typing works too", async ({
    page,
  }, testInfo) => {
    await page.goto("/registered");
    if (isPhone(testInfo.project.name))
      await page.getByRole("button", { name: /^Filters/ }).click();
    const filters = page.getByRole("region", { name: "Filters" });
    const age = filters.getByRole("spinbutton", { name: "Age" });
    // A person's taps are 100 ms+ apart; the stepper ignores clicks closer than 60 ms (a duplicated tap).
    const tapOlder = async (times: number) => {
      for (let i = 0; i < times; i++) {
        if (i > 0) await page.waitForTimeout(100);
        await filters.getByRole("button", { name: "Older" }).click();
      }
    };
    await tapOlder(3);
    await expect(page).toHaveURL(/\/registered\?age=3$/);
    await expect(age).toHaveValue("3");
    await filters.getByRole("button", { name: "Younger" }).click();
    await expect(page).toHaveURL(/\/registered\?age=2$/);
    await age.fill("12");
    await expect(page).toHaveURL(/\/registered\?age=12$/);
    // No one is 0: typing it, or − from 1, goes back to all ages.
    await age.fill("0");
    await expect(page).toHaveURL(/\/registered$/);
    await expect(age).toHaveValue("");
    await expect(age).toHaveAttribute("placeholder", "All ages");
    await filters.getByRole("button", { name: "Older" }).click();
    await expect(page).toHaveURL(/\/registered\?age=1$/);
    await filters.getByRole("button", { name: "Younger" }).click();
    await expect(page).toHaveURL(/\/registered$/);
    await expect(age).toHaveValue("");
    // The pill's ✕ clears the field, even back to a URL the form itself went to before.
    await tapOlder(3);
    await expect(page).toHaveURL(/\/registered\?age=3$/);
    if (isPhone(testInfo.project.name)) await page.keyboard.press("Escape");
    await page.getByRole("link", { name: "Remove Age 3" }).click();
    await expect(page).toHaveURL(/\/registered$/);
    if (isPhone(testInfo.project.name))
      await page.getByRole("button", { name: /^Filters/ }).click();
    await expect(age).toHaveValue("");
  });

  test("several days, upcoming or all seasons, and pills that remove a filter", async ({
    page,
  }, testInfo) => {
    await page.goto("/registered");
    const phone = isPhone(testInfo.project.name);
    if (phone) await page.getByRole("button", { name: /^Filters/ }).click();
    const filters = page.getByRole("region", { name: "Filters" });
    await expect(filters.getByLabel("Season")).toHaveValue("");
    await expect(filters.getByLabel("Season").locator("option").nth(0)).toHaveText(
      "Upcoming seasons",
    );
    await filters.getByRole("checkbox", { name: "Tuesday" }).check();
    await expect(page).toHaveURL(/[?&]day=tue\b/);
    await filters.getByRole("checkbox", { name: "Thursday" }).check();
    await expect(page).toHaveURL(/[?&]day=tue&day=thu$/);
    await filters.getByLabel("Season").selectOption("all");
    await expect(page).toHaveURL(/[?&]season=all\b/);
    if (phone) await page.keyboard.press("Escape");

    const pills = page.getByRole("list", { name: "Filters in use" });
    await expect(pills.getByRole("link")).toHaveText(["All seasons✕", "Tuesday✕", "Thursday✕"]);
    await pills.getByRole("link", { name: "Remove Tuesday" }).click();
    await expect(page).toHaveURL(/\/registered\?season=all&day=thu$/);
    // The form follows: Tuesday is unticked, Thursday still ticked.
    if (phone) await page.getByRole("button", { name: /^Filters/ }).click();
    await expect(filters.getByRole("checkbox", { name: "Tuesday" })).not.toBeChecked();
    await expect(filters.getByRole("checkbox", { name: "Thursday" })).toBeChecked();
  });

  test("a card opens its details: when, fees and Enroll; Esc closes it", async ({ page }) => {
    await page.goto("/registered");
    await page.waitForLoadState("networkidle");
    await page.getByRole("article").first().getByRole("heading").getByRole("link").click();
    const dialog = page.getByRole("dialog");
    await expect(dialog.getByRole("heading", { name: "H3O Swim For Life 1" })).toBeVisible();
    // The program's dates and classes top left, then the meeting's days (with its own
    // dates, which differ in the mock) small and its time large.
    await expect(dialog.getByText(/\s·\s\d+\sclasses$/)).toBeVisible(); // non-breaking spaces
    await expect(dialog.getByText("Sat · Sep 26 – Dec 12", { exact: true })).toBeVisible();
    await expect(dialog.getByText("8:30 AM – 9:00 AM", { exact: true })).toBeVisible();
    await expect(dialog.getByText("Non-resident")).toBeVisible();
    await expect(dialog.getByText("$298.00")).toBeVisible();
    await expect(dialog.getByRole("link", { name: /Enroll now/ })).toBeVisible();
    await expect(page).toHaveURL(/\/registered\/158821$/);
    await page.keyboard.press("Escape");
    await expect(dialog).toHaveCount(0);
    await expect(page).toHaveURL(/\/registered$/);
  });

  test("a program page loads directly; unknown ids are not found", ANY_SIZE, async ({ page }) => {
    await page.goto("/registered/158821");
    // The accessible name leaves out the activity icon (aria-hidden).
    await expect(page.getByRole("heading", { level: 1 })).toHaveAccessibleName(
      "H3O Swim For Life 1",
    );
    await expect(page.locator('meta[name="robots"]').first()).toHaveAttribute("content", /noindex/);
    // The name is h1 here, so its sections are h2 (h3 in the popup, under its h2 name).
    await expect(page.getByRole("heading", { level: 2, name: "Good to know" })).toBeVisible();
    await expect(page.getByRole("link", { name: "All registered programs" })).toHaveAttribute(
      "href",
      "/registered",
    );
    await page.goto("/registered/999999");
    await expect(page.getByRole("heading", { name: /^404/ })).toBeVisible();
    await expect(page.locator('meta[name="robots"]').first()).toHaveAttribute("content", /noindex/);
  });

  test(
    "Add to calendar gives the program's classes as a weekly event",
    ANY_SIZE,
    async ({ page, request }) => {
      await page.goto("/registered/158821");
      const add = page.getByRole("link", { name: "Add to calendar" });
      await expect(add).toHaveAttribute("href", "/registered/158821/calendar");
      const response = await request.get("/registered/158821/calendar");
      expect(response.headers()["content-type"]).toMatch(/^text\/calendar/);
      const ics = await response.text();
      expect(ics).toContain("SUMMARY:H3O Swim For Life 1");
      // Saturdays 8:30 from Sep 26 to Dec 12 (the fixture's meeting pattern).
      expect(ics).toContain("DTSTART;TZID=America/Toronto:20260926T083000");
      expect(ics).toContain("RRULE:FREQ=WEEKLY;BYDAY=SA;UNTIL=20261213T050000Z");
      expect((await request.get("/registered/999999/calendar")).status()).toBe(404);
    },
  );
});
