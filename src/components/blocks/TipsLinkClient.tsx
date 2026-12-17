"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { sendGAEvent } from "@next/third-parties/google";
import type { Map as LeafletMap } from "leaflet";
import "leaflet/dist/leaflet.css";
import { BASEMAP } from "@/lib/basemap";
import type { TipCategory } from "@/lib/tips-link";

/**
 * The interactive pieces of the tips page (`/t/<slug>`, card #1615): the
 * GA4 clicks the copy asks for (§4.4, §4.5) and the map without a route.
 * Everything else on the page is server-rendered.
 */

/**
 * A ticket or offer link. `tips_ticket_click` carries the form (`link` or
 * `whatsapp`); `tips_offer_click` the form of the offer (link, call, WhatsApp).
 * The `rel` is the caller's: a ticket is `nofollow ugc noopener`, an offer is
 * `sponsored nofollow noopener` (spec §0.18, §12 item 7).
 */
export function TipsOutLink({
  href,
  event,
  form,
  rel,
  className,
  testId,
  newWindow = true,
  children,
}: {
  href: string;
  event: "tips_ticket_click" | "tips_offer_click";
  form: "link" | "whatsapp" | "call";
  rel: string;
  className: string;
  testId: string;
  newWindow?: boolean;
  children: ReactNode;
}) {
  return (
    <a
      href={href}
      rel={rel}
      {...(newWindow ? { target: "_blank" } : {})}
      onClick={() => sendGAEvent({ event, form })}
      data-testid={testId}
      className={className}
    >
      {children}
    </a>
  );
}

/** A category chip: a plain link (`?c=`) that also tells GA4 which one was used. */
export function TipsFilterLink({
  href,
  category,
  className,
  current,
  children,
}: {
  href: string;
  category: TipCategory | "all";
  className: string;
  current: boolean;
  children: ReactNode;
}) {
  return (
    <a
      href={href}
      aria-current={current ? "true" : undefined}
      onClick={() => sendGAEvent({ event: "tips_filter_used", category })}
      data-testid={`tips-filter-${category}`}
      className={className}
    >
      {children}
    </a>
  );
}

export interface TipsMapPin {
  lat: number;
  lng: number;
  category: TipCategory;
}

/** Pin fill per category: shape is the same, the glyph tells them apart (spec §0.8). */
const PIN_COLOR: Record<TipCategory, string> = {
  places: "#007aa5",
  events: "#6d28d9",
  ads: "#b45309",
  misc: "#475569",
};
const PIN_GLYPH: Record<TipCategory, string> = { places: "●", events: "▦", ads: "%", misc: "◆" };

/**
 * The map of the package: the pins of the tips that have a place, no line, no
 * numbers, and no interaction (BR-ROTA-014 item 1.b; spec §0.17). Complementary
 * content: the HTML already carries every tip, so the map paints after it and
 * its box is reserved by the caller (no layout shift).
 */
export function TipsMap({ pins, label }: { pins: TipsMapPin[]; label: string }) {
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = box.current;
    if (!el || pins.length === 0) return;
    let map: LeafletMap | null = null;
    let cancelled = false;
    void import("leaflet").then((L) => {
      if (cancelled || !box.current) return;
      map = L.map(el, {
        zoomControl: false,
        dragging: false,
        touchZoom: false,
        scrollWheelZoom: false,
        doubleClickZoom: false,
        boxZoom: false,
        keyboard: false,
        attributionControl: true,
      });
      L.tileLayer(BASEMAP.url, BASEMAP.options).addTo(map);
      const points: [number, number][] = [];
      for (const pin of pins) {
        points.push([pin.lat, pin.lng]);
        L.marker([pin.lat, pin.lng], {
          interactive: false,
          keyboard: false,
          icon: L.divIcon({
            className: "",
            iconSize: [28, 28],
            iconAnchor: [14, 14],
            html: `<span style="display:flex;width:28px;height:28px;border-radius:9999px;align-items:center;justify-content:center;background:${PIN_COLOR[pin.category]};color:#fff;font:700 13px/1 sans-serif;border:2px solid #fff;box-shadow:0 1px 4px rgb(11 18 32 / .35)" aria-hidden="true">${PIN_GLYPH[pin.category]}</span>`,
          }),
        }).addTo(map);
      }
      map.fitBounds(L.latLngBounds(points), { padding: [32, 32], maxZoom: 15 });
    });
    return () => {
      cancelled = true;
      map?.remove();
    };
  }, [pins]);

  return <div ref={box} role="img" aria-label={label} data-testid="tips-map" className="absolute inset-0" />;
}
