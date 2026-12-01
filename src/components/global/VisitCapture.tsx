"use client";

import { useVisitCapture } from "@/lib/conversionHooks";

/**
 * The visit row of a load that came from outside the site (#1370, epic #1367).
 * Renders nothing; in the layout so it covers every page, inside the consent
 * provider like every capture, and it stays out of the shared links, whose
 * own hook decides (`pageOwnsItsCapture`).
 */
export function VisitCapture() {
  useVisitCapture();
  return null;
}
