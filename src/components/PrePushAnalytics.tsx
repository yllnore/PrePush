"use client";

import { Analytics, type BeforeSendEvent } from "@vercel/analytics/next";

function filterAnalyticsUrl(event: BeforeSendEvent): BeforeSendEvent | null {
  const { origin, pathname, search } = window.location;
  if (pathname !== "/") return null;

  // The Next.js SDK can use the name of an empty query parameter as a route segment.
  for (const value of new URLSearchParams(search).values()) {
    if (value === "") return null;
  }

  if (document.referrer) {
    const referrer = new URL(document.referrer);
    if (referrer.href !== `${referrer.origin}/`) return null;
  }

  return { ...event, url: `${origin}/` };
}

export function PrePushAnalytics() {
  return <Analytics beforeSend={filterAnalyticsUrl} />;
}
