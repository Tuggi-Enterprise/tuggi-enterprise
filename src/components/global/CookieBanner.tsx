"use client";

import { useState, useEffect, useRef, useId, type KeyboardEvent } from "react";
import { useTranslations } from "next-intl";
import { motion, AnimatePresence, useReducedMotion } from "framer-motion";
import { ChevronUp } from "lucide-react";
import { Link } from "@/i18n/routing";
import { useNoticeTerritory } from "@/components/global/AttributionGateProvider";
import {
  answerConsent,
  consentPromptNeeded,
  forgetAttribution,
  isGranted,
  purposesShown,
  storedConsent,
  writeConsent,
  CONSENT_PURPOSES,
  type ConsentPurpose,
  type StoredConsent,
} from "@/lib/consent";

/**
 * How much room the consent banner is taking at the bottom of the viewport,
 * published on <html> as a CSS length ("0px" when the banner is not showing).
 *
 * This banner is legally required and sits above everything (z-[100]), so any
 * other bottom-fixed element has to stack on top of it instead of being covered
 * — a covered element is unclickable, which cost us the download CTA on the
 * /d/<slug> QR landing page. Consumers read this variable as their `bottom`
 * offset; they must not keep their own copy of the consent state, and they must
 * not assume a fixed height (the copy wraps to 2 or 3 lines depending on the
 * locale, and the iOS safe-area inset is part of the measurement).
 */
export const COOKIE_BANNER_HEIGHT_VAR = "--cookie-banner-height";

/**
 * Whether the cookie notice is on screen, from the height it publishes on
 * <html> (`COOKIE_BANNER_HEIGHT_VAR`); above zero means open. For a bottom-fixed
 * bar that steps aside while the notice is up, so two bars never stack over the
 * content (partner page and Tuggi's own page, #1254). Off, it reads nothing.
 */
export function useCookieNoticeOpen(enabled = true): boolean {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!enabled) return;
    const root = document.documentElement;
    const read = () => setOpen((parseFloat(root.style.getPropertyValue(COOKIE_BANNER_HEIGHT_VAR)) || 0) > 0);
    read();
    const observer = new MutationObserver(read);
    observer.observe(root, { attributes: true, attributeFilter: ["style"] });
    return () => observer.disconnect();
  }, [enabled]);
  return open;
}

/**
 * How long the notice waits for the gate's verdict before it opens with the
 * three switches anyway (spec of #1374 §6: a slow or failed verdict is the
 * gated variant, BR-USUARIO-033 item 2). The verdict is one same-origin GET
 * that answers in tens of milliseconds; three seconds is a rural 3G, and past
 * it the visitor has already started reading the page.
 */
export const NOTICE_VERDICT_WAIT_MS = 3000;

/**
 * The permanent way back to the choice, BR-USUARIO-033 item 9: the footer's
 * "Cookie preferences" fires this with itself as the detail, and the notice
 * opens on the switches, with the focus going back to it on the way out.
 */
const PREFERENCES_EVENT = "tuggi:cookie-preferences";

export function openCookiePreferences(returnFocusTo: HTMLElement): void {
  window.dispatchEvent(new CustomEvent<HTMLElement>(PREFERENCES_EVENT, { detail: returnFocusTo }));
}

type Switches = Record<ConsentPurpose, boolean>;

/** What each switch shows: what counts today, never a guess (spec §2, item 8.b). */
function switchesOf(consent: StoredConsent | null): Switches {
  const switches = {} as Switches;
  for (const purpose of CONSENT_PURPOSES) switches[purpose] = isGranted(consent, purpose);
  return switches;
}

/** Whether any purpose changed between yes and not-yes: then the page has to reload to act on it. */
function grantsChanged(before: StoredConsent | null, after: StoredConsent): boolean {
  return CONSENT_PURPOSES.some((purpose) => isGranted(before, purpose) !== isGranted(after, purpose));
}

const LABEL_KEYS: Record<ConsentPurpose, { label: "partnerLabel" | "originLabel" | "audienceLabel"; hint: "partnerHint" | "originHint" | "audienceHint" }> = {
  attribution: { label: "partnerLabel", hint: "partnerHint" },
  origin: { label: "originLabel", hint: "originHint" },
  audience: { label: "audienceLabel", hint: "audienceHint" },
};

/**
 * The same class on Decline, Accept and Save, on purpose: BR-USUARIO-033 item
 * 8.b puts Accept and Decline on the same level, and the spec makes them
 * identical (white with dark ink, 18.72:1; the brand blue only takes white ink,
 * which fails SC 1.4.3 at this size).
 */
const ANSWER_BUTTON =
  "h-10 rounded-full bg-white text-tuggi-dark text-sm font-semibold hover:bg-slate-200 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-tuggi-dark";

/**
 * The cookie notice, BR-USUARIO-033 items 8 and 9 and the edge case of the
 * three trackers (#1374); the form is `docs/design/spec-aviso-de-cookies-duas-finalidades-2026-12.md`.
 *
 * WHICH VARIANT, AND WHEN. The territory decides it before the card paints:
 * three switches where the capture asks first, only the audience one in
 * Brazil and the United States (item 8.e). It reads the verdict the provider
 * around it already asked, and once the card is up the variant never changes.
 */
export const CookieBanner = () => {
  const t = useTranslations("CookieBanner");
  const reduceMotion = useReducedMotion();
  const verdict = useNoticeTerritory();
  /** The territory of this notice, locked once: null until it is known or the wait ran out. */
  const [gated, setGated] = useState<boolean | null>(null);
  const [showBanner, setShowBanner] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [switches, setSwitches] = useState<Switches>(() => switchesOf(null));
  /** The footer button that reopened the choice, if that is how it opened (item 9). */
  const [reopenedFrom, setReopenedFrom] = useState<HTMLElement | null>(null);
  /** Bumped by each reopening from the footer; the focus follows it to the first switch. */
  const [reopenings, setReopenings] = useState(0);

  const bannerRef = useRef<HTMLElement>(null);
  const customizeRef = useRef<HTMLButtonElement>(null);
  const firstSwitchRef = useRef<HTMLInputElement>(null);
  const panelId = useId();
  const switchIdBase = useId();

  // Lock the territory: the verdict, or the gated variant when it is slow.
  useEffect(() => {
    if (gated !== null) return;
    const lock = (lockedGated: boolean) => {
      const stored = storedConsent();
      setGated(lockedGated);
      setSwitches(switchesOf(stored));
      setShowBanner(consentPromptNeeded(stored, lockedGated));
    };
    if (verdict.settled) {
      lock(verdict.gated);
      return;
    }
    const timer = window.setTimeout(() => lock(true), NOTICE_VERDICT_WAIT_MS);
    return () => window.clearTimeout(timer);
  }, [gated, verdict.settled, verdict.gated]);

  // The footer's way back (item 9): open on the switches, in the stored state.
  useEffect(() => {
    const reopen = (event: Event) => {
      const trigger = (event as CustomEvent<HTMLElement>).detail ?? null;
      if (gated === null) setGated(verdict.settled ? verdict.gated : true);
      setSwitches(switchesOf(storedConsent()));
      setReopenedFrom(trigger);
      setExpanded(true);
      setShowBanner(true);
      setReopenings((count) => count + 1);
    };
    window.addEventListener(PREFERENCES_EVENT, reopen);
    return () => window.removeEventListener(PREFERENCES_EVENT, reopen);
  }, [gated, verdict.settled, verdict.gated]);

  useEffect(() => {
    if (reopenings > 0) firstSwitchRef.current?.focus();
  }, [reopenings]);

  // Publish the banner's real height while it is up, and clear it as soon as
  // the visitor answers. offsetHeight (not getBoundingClientRect) on purpose:
  // the entrance/exit animation is a transform, and a transformed box would
  // report a height the layout below does not actually need.
  useEffect(() => {
    const root = document.documentElement;
    const reset = () => root.style.setProperty(COOKIE_BANNER_HEIGHT_VAR, "0px");

    const banner = bannerRef.current;
    if (!showBanner || !banner) {
      reset();
      return;
    }

    const publish = () => root.style.setProperty(COOKIE_BANNER_HEIGHT_VAR, `${banner.offsetHeight}px`);

    publish();
    const observer = new ResizeObserver(publish);
    observer.observe(banner);

    return () => {
      observer.disconnect();
      reset();
    };
  }, [showBanner]);

  const territoryGated = gated ?? true;
  const shown = purposesShown(territoryGated);

  const close = (focusTarget: HTMLElement | null) => {
    setShowBanner(false);
    setExpanded(false);
    setReopenedFrom(null);
    focusTarget?.focus();
  };

  /**
   * Records the choice on the switches shown here. A switch that was not shown
   * keeps what it had (the edge case of an answer given outside the gate).
   * Withdrawing the attribution erases `tuggi_attr` (item 9), only where that
   * switch exists: in Brazil the capture does not depend on it.
   *
   * The reload is what turns a changed answer into behaviour: the trackers
   * mount or stop, and the gate's verdict is asked again with the new cookie.
   * An answer that changes nothing that runs (a first Decline) does not reload,
   * and the focus goes where the visitor can keep reading (spec §3).
   */
  const answer = (choice: Partial<Switches>) => {
    const previous = storedConsent();
    const next = answerConsent(previous, territoryGated, choice);
    writeConsent(next);
    if (territoryGated && next.answers.attribution === "denied") forgetAttribution();
    if (grantsChanged(previous, next)) {
      window.location.reload();
      return;
    }
    close(reopenedFrom ?? document.getElementById("main-content"));
  };

  const all = (value: boolean): Partial<Switches> => Object.fromEntries(shown.map((purpose) => [purpose, value]));

  /**
   * Esc, heard on the notice and not on the document so it never steals the
   * site menu's (spec §3). Reopened from the footer, it closes the whole card
   * without saving and goes back to the footer button (§6). Otherwise it folds
   * the switches back, keeping what was moved in memory, and does nothing
   * when they are already folded.
   */
  const onKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    if (event.key !== "Escape") return;
    if (reopenedFrom) {
      event.stopPropagation();
      close(reopenedFrom);
      return;
    }
    if (!expanded) return;
    event.stopPropagation();
    setExpanded(false);
    customizeRef.current?.focus();
  };

  return (
    <AnimatePresence>
      {showBanner && gated !== null && (
        <motion.section
          ref={bannerRef}
          aria-label={t("regionLabel")}
          onKeyDown={onKeyDown}
          initial={reduceMotion ? false : { y: 100, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          exit={reduceMotion ? { opacity: 0 } : { y: 100, opacity: 0 }}
          // Bottom padding is spelled out per side so it can carry the iOS
          // home-indicator inset; whatever stacks on top of the banner clears
          // it too, because the height above is measured. The strip lets taps
          // through its transparent margin; only the card takes them.
          className="pointer-events-none fixed bottom-0 left-0 right-0 z-[100] px-3 pt-2 pb-[calc(0.75rem_+_env(safe-area-inset-bottom))] md:px-6 md:pt-6 md:pb-[calc(1.5rem_+_env(safe-area-inset-bottom))]"
        >
          <div className="pointer-events-auto max-w-7xl mx-auto max-h-[calc(100dvh-1.5rem)] overflow-y-auto bg-tuggi-dark text-white px-4 py-3 md:p-6 rounded-2xl shadow-2xl border border-white/10 flex flex-col">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-2 md:gap-6">
              <p className="text-xs md:text-base text-slate-300 max-w-3xl text-left leading-snug md:leading-relaxed">
                {t(territoryGated ? "textGated" : "textUngated")}{" "}
                {/* The policy names each tool this banner switches on — card #818,
                    BR-USUARIO-028 item 1. `cookies` is the id of `s1Item10`. */}
                <Link
                  href={{ pathname: "/trust-center/privacy-policy", hash: "cookies" }}
                  className="underline text-white hover:text-tuggi-primary transition-colors rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-tuggi-dark"
                >
                  {t("policyLink")}
                </Link>
              </p>
              <div className="flex items-center gap-2 md:gap-4 md:shrink-0">
                <button
                  ref={customizeRef}
                  type="button"
                  aria-expanded={expanded}
                  aria-controls={panelId}
                  onClick={() => setExpanded((open) => !open)}
                  className="h-10 px-1 inline-flex items-center gap-1 text-sm font-semibold text-white underline underline-offset-4 rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-tuggi-dark"
                >
                  {t("customize")}
                  <ChevronUp aria-hidden="true" className={`h-4 w-4 shrink-0 ${expanded ? "rotate-180" : ""}`} />
                </button>
                {!expanded && (
                  <div className="grid grid-cols-2 gap-2 flex-1 md:flex-none md:gap-4 md:w-72">
                    <button type="button" onClick={() => answer(all(false))} className={ANSWER_BUTTON}>
                      {t("decline")}
                    </button>
                    <button type="button" onClick={() => answer(all(true))} className={ANSWER_BUTTON}>
                      {t("accept")}
                    </button>
                  </div>
                )}
              </div>
            </div>

            <fieldset
              id={panelId}
              hidden={!expanded}
              className="border-t border-white/10 mt-1 pt-0.5 md:mt-4 md:pt-2"
            >
              <legend className="sr-only">{t("choicesLegend")}</legend>
              <div className="divide-y divide-white/10 md:divide-y-0 md:grid md:grid-cols-3 md:gap-x-8">
                {shown.map((purpose, index) => {
                  const id = `${switchIdBase}-${purpose}`;
                  const checked = switches[purpose];
                  return (
                    <label
                      key={purpose}
                      htmlFor={id}
                      className="flex items-center justify-between gap-3 min-h-11 py-2.5 md:max-w-md cursor-pointer"
                    >
                      <span className="min-w-0">
                        <span id={`${id}-name`} className="block text-sm md:text-[15px] font-semibold text-white">
                          {t(LABEL_KEYS[purpose].label)}
                        </span>
                        <span id={`${id}-hint`} className="block text-xs md:text-sm text-slate-300">
                          {t(LABEL_KEYS[purpose].hint)}
                        </span>
                      </span>
                      <input
                        ref={index === 0 ? firstSwitchRef : undefined}
                        id={id}
                        type="checkbox"
                        role="switch"
                        aria-checked={checked}
                        aria-labelledby={`${id}-name`}
                        aria-describedby={`${id}-hint`}
                        checked={checked}
                        onChange={(event) => {
                          const value = event.target.checked;
                          setSwitches((current) => ({ ...current, [purpose]: value }));
                        }}
                        className="peer sr-only"
                      />
                      {/* Off is hollow with the knob left, on is filled with the
                          knob right: told apart without colour (SC 1.4.1). */}
                      <span
                        aria-hidden="true"
                        className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border-2 transition-colors peer-focus-visible:ring-2 peer-focus-visible:ring-white peer-focus-visible:ring-offset-2 peer-focus-visible:ring-offset-tuggi-dark ${
                          checked ? "bg-tuggi-primary border-tuggi-primary" : "border-tuggi-border"
                        }`}
                      >
                        <span
                          className={`h-4 w-4 rounded-full transition-transform ${
                            checked ? "translate-x-[22px] bg-white" : "translate-x-0.5 bg-slate-300"
                          }`}
                        />
                      </span>
                    </label>
                  );
                })}
              </div>
              <div className="mt-2 md:mt-4 flex md:justify-end">
                <button type="button" onClick={() => answer(switches)} className={`${ANSWER_BUTTON} w-full md:w-72`}>
                  {t("save")}
                </button>
              </div>
            </fieldset>
          </div>
        </motion.section>
      )}
    </AnimatePresence>
  );
};
