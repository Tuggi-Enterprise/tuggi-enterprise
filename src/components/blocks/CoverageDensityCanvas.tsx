"use client";

import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import type { ReactNode } from "react";
import { useTranslations } from "next-intl";

import {
  COVERED_FILL,
  MAP_FRAME,
  MAP_LAND_FILL,
  MAP_LAND_STROKE,
  MAP_OCEAN_FILL,
  SELECTED_FILL,
  UNDRAWN_COUNTRIES,
  snapshotCountryOf,
  type CountryOption,
} from "@/lib/coverage-density";

interface Props {
  /**
   * The countries where Tuggi is, written in the page's language and already
   * in its alphabetical order, resolved by the server (`countryOptions`). A
   * prop and not a computation here because this component renders on both
   * sides of hydration, and `Intl.DisplayNames` is the browser's ICU on one
   * side and Node's on the other (#215).
   */
  countries: CountryOption[];
}

/** A parsed TopoJSON document, as `react-simple-maps` accepts it. */
type Topology = Record<string, unknown>;

/**
 * The drawing's two heavy halves, and they are one state because the drawing is
 * useless in halves: `react-simple-maps` (plus the `d3-geo` it pulls in) and the
 * countries TopoJSON.
 */
type MapKit = { rsm: typeof import("react-simple-maps"); countries: Topology };

/**
 * How far ahead of the frame the loading starts, in CSS pixels of the scroll
 * root. Roughly a mobile viewport of lead: enough that a reader scrolling at a
 * normal pace finds the drawing already there, and not so much that the block
 * is loaded from the top of a page where it sits below seven other ones.
 */
const LOAD_AHEAD_PX = 600;

/**
 * The world map of `CoverageDensityMap`, and the select that points at one
 * country on it (#1483).
 *
 * The select is the list of countries in the HTML the server sends: every
 * option is rendered on the server, in the alphabetical order of the page's
 * language, so a reader without JavaScript, a crawler and a screen reader get
 * the answer to "is my destination in it?" without the drawing
 * (DS-COMPONENTE-006). With JavaScript, picking a country paints it in its own
 * colour on the map; touching a country on the map picks it in the select.
 *
 * The `<svg>` is `aria-hidden` and nothing inside it is focusable:
 * `react-simple-maps` hardcodes `tabIndex="0"` on every `<path>` it renders,
 * and `restProps` are spread after it, so `tabIndex={-1}` below wins.
 *
 * **Nothing heavy is loaded until the frame is close to the viewport** (#223):
 * `react-simple-maps` is imported dynamically and the TopoJSON is fetched from
 * the same `IntersectionObserver`. The frame reserves its own aspect ratio
 * from the first paint, so the deferral costs no layout shift. A failed fetch
 * removes the frame instead of leaving an empty rectangle (spec §3.5): the
 * select and the legend still say everything.
 */
export function CoverageDensityCanvas({ countries }: Props) {
  const t = useTranslations("Coverage.Density");
  const selectId = useId();
  const [kit, setKit] = useState<MapKit | null>(null);
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);
  const [selected, setSelected] = useState("");
  const [hovered, setHovered] = useState<string | null>(null);
  // Measured in the pointer handler, not read off the ref while rendering: the
  // tooltip flips side near the right edge, and that decision needs the frame
  // width at the moment the pointer moved.
  const [tooltipPos, setTooltipPos] = useState({ x: 0, y: 0, width: 0 });
  const frameRef = useRef<HTMLDivElement>(null);

  // The gate. Unguarded `IntersectionObserver` is the house pattern here
  // (RouteStops, StickyCta) and the callback is asynchronous even for an
  // element already on screen, which is why nothing below sets state in the
  // body of an effect.
  useEffect(() => {
    const frame = frameRef.current;
    if (!frame) return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          observer.disconnect();
          setLoading(true);
        }
      },
      { rootMargin: `${LOAD_AHEAD_PX}px` }
    );
    observer.observe(frame);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!loading) return;
    let alive = true;

    Promise.all([
      import("react-simple-maps"),
      fetch("/countries-world.json").then((res) => {
        if (!res.ok) throw new Error(`/countries-world.json: ${res.status}`);
        return res.json();
      }),
    ])
      .then(([rsm, world]) => {
        if (alive) setKit({ rsm, countries: world });
      })
      .catch(() => {
        if (alive) setFailed(true);
      });

    return () => {
      alive = false;
    };
  }, [loading]);

  const labels = useMemo(
    () => new Map(countries.map((option) => [option.country, option.label])),
    [countries]
  );

  const handleMouseMove = useCallback((event: React.MouseEvent<HTMLDivElement>) => {
    const rect = frameRef.current?.getBoundingClientRect();
    if (!rect) return;
    setTooltipPos({ x: event.clientX - rect.left, y: event.clientY - rect.top, width: rect.width });
  }, []);

  const flipTooltip = tooltipPos.x > tooltipPos.width * 0.72;

  // Assembled before the return, and not inside a ternary, because the three
  // components only exist once the dynamic import has resolved: `kit` is what
  // narrows them from "maybe undefined" to usable, in one place.
  let drawing: ReactNode = null;

  if (kit) {
    const { ComposableMap, Geographies, Geography } = kit.rsm;
    const still = { outline: "none" };

    drawing = (
      <ComposableMap
        projection={MAP_FRAME.projection}
        projectionConfig={{ scale: MAP_FRAME.scale, center: MAP_FRAME.center }}
        width={MAP_FRAME.width}
        height={MAP_FRAME.height}
        style={{ width: "100%", height: "100%" }}
        aria-hidden="true"
      >
        {/* Every country of the world, grey; the ones where Tuggi is, whole and
            in one colour. No region, no density, no number. */}
        <Geographies geography={kit.countries}>
          {({ geographies }) =>
            geographies
              .filter((shape) => !UNDRAWN_COUNTRIES.has(shape.properties.name))
              .map((shape) => {
                const country = snapshotCountryOf(shape.properties.name);
                const covered = labels.has(country);
                if (!covered) {
                  return (
                    <Geography
                      key={shape.rsmKey}
                      geography={shape}
                      tabIndex={-1}
                      style={{
                        default: { fill: MAP_LAND_FILL, stroke: MAP_LAND_STROKE, strokeWidth: 0.4, ...still },
                        hover: { fill: MAP_LAND_FILL, stroke: MAP_LAND_STROKE, strokeWidth: 0.4, ...still },
                        pressed: still,
                      }}
                    />
                  );
                }
                const fill = selected === country ? SELECTED_FILL : COVERED_FILL;
                return (
                  <Geography
                    key={shape.rsmKey}
                    geography={shape}
                    tabIndex={-1}
                    data-country={country}
                    data-selected={selected === country ? "" : undefined}
                    onMouseEnter={() => setHovered(country)}
                    onMouseLeave={() => setHovered(null)}
                    onClick={() => setSelected(country)}
                    style={{
                      default: { fill, stroke: MAP_LAND_STROKE, strokeWidth: 0.4, cursor: "pointer", ...still },
                      hover: { fill, stroke: MAP_LAND_STROKE, strokeWidth: 0.8, cursor: "pointer", ...still },
                      pressed: still,
                    }}
                  />
                );
              })
          }
        </Geographies>
      </ComposableMap>
    );
  } else if (loading) {
    drawing = (
      <div className="w-full h-full flex items-center justify-center">
        <div className="w-8 h-8 border-2 border-tuggi-primary border-t-transparent rounded-full animate-spin motion-reduce:animate-none" />
      </div>
    );
  }

  return (
    <>
      <div className="mx-auto mb-6 flex max-w-md flex-col gap-2">
        <label htmlFor={selectId} className="text-sm font-semibold text-gray-300">
          {t("countrySelectLabel")}
        </label>
        <select
          id={selectId}
          data-part="country-select"
          value={selected}
          onChange={(event) => setSelected(event.target.value)}
          className="min-h-12 w-full rounded-xl border border-white/20 bg-tuggi-dark px-4 text-base font-semibold text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-tuggi-primary focus-visible:ring-offset-2 focus-visible:ring-offset-tuggi-dark"
        >
          <option value="">{t("filterAll")}</option>
          {countries.map((option) => (
            <option key={option.country} value={option.country}>
              {option.label}
            </option>
          ))}
        </select>
      </div>

      {!failed && (
        <div
          ref={frameRef}
          data-part="map-frame"
          onMouseMove={handleMouseMove}
          className="relative w-full max-w-5xl mx-auto rounded-3xl border border-white/5 overflow-hidden shadow-2xl"
          // The frame's aspect is the viewBox's, declared from the same constant
          // the projection uses, so the world fills it and the reserved ratio
          // keeps the block's CLS at zero.
          style={{
            aspectRatio: `${MAP_FRAME.width} / ${MAP_FRAME.height}`,
            backgroundColor: MAP_OCEAN_FILL,
          }}
        >
          {drawing}

          {hovered && (
            <div
              className="absolute pointer-events-none z-20 rounded-xl border border-white/10 bg-tuggi-dark/95 px-4 py-2 text-sm font-bold text-white shadow-2xl"
              style={{
                left: flipTooltip ? "auto" : tooltipPos.x + 16,
                right: flipTooltip ? tooltipPos.width - tooltipPos.x + 16 : "auto",
                top: Math.max(8, tooltipPos.y - 48),
              }}
            >
              {labels.get(hovered)}
            </div>
          )}
        </div>
      )}
    </>
  );
}
