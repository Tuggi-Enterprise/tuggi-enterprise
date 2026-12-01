"use client";

import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { buildAppStoreUrl, isAttributablePartnerId } from "@/lib/app-meta";
import { sendStoreClick, visitUtmOf, type StoreId } from "@/lib/store-click";
import { resolvePricing, type BaseMarketPricing } from "@/lib/pricing";
import { attributionIpEndpoint, clickToken, readStoredAttribution } from "@/lib/attribution";
import {
  arrivalOrigin,
  claimVisitCapture,
  originFieldsOf,
  pageOwnsItsCapture,
  pinArrivalOrigin,
  spendPageLoadCapture,
  subscribeArrivalOrigin,
  INVITE_ORIGIN,
  type ArrivalOrigin,
} from "@/lib/arrival-origin";
import { useAttributionAllowed, useOriginAllowed } from "@/components/global/AttributionGateProvider";
import { useDownloadTapTarget } from "@/components/global/DownloadTapScope";
import { sendDownloadTap } from "@/lib/download-tap";

export type Platform = "ios" | "android" | "desktop";

function detectPlatform(): Platform {
  if (typeof navigator === "undefined") return "desktop";
  const ua = navigator.userAgent || (navigator as unknown as { vendor?: string }).vendor || "";
  if (/iPad|iPhone|iPod/.test(ua) && !(window as unknown as { MSStream?: unknown }).MSStream) {
    return "ios";
  }
  if (/android/i.test(ua)) return "android";
  return "desktop";
}

const noopSubscribe = () => () => {};
const serverPlatform = (): Platform => "desktop";

/**
 * Device platform from the UA. Via useSyncExternalStore so the server snapshot
 * is "desktop" (renders the both-stores variant) and the client resolves the
 * real platform on hydration — no setState-in-effect, no hydration mismatch.
 * Layout must reserve space so the desktop→mobile switch never shifts height.
 */
export function usePlatform(): Platform {
  return useSyncExternalStore(noopSubscribe, detectPlatform, serverPlatform);
}

/**
 * Fetch the visitor's country once (from the edge /api/geo route) and resolve
 * the base-market price — BR-MONETIZACAO-069.
 *
 * `null` is the resting answer and it means one thing on purpose: **no price to
 * publish**. Not resolved yet, geo down, response malformed, country outside
 * the three base markets — the card renders the same store note for all of
 * them, so the caller has one branch and no state to distinguish. Until
 * 2026-08-16 the failure path called `resolvePricing(null)` and landed on a US
 * tier, which is the fallback the rule now forbids: no error path may end in a
 * number.
 */
export function useGeoPricing(): BaseMarketPricing | null {
  const [pricing, setPricing] = useState<BaseMarketPricing | null>(null);

  useEffect(() => {
    let alive = true;
    fetch("/api/geo")
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error("geo failed"))))
      .then((data: unknown) => {
        // Shape-checked, not trusted: a 200 carrying HTML, a number or a
        // missing field must reach the store note, not `resolvePricing`.
        const country = (data as { country?: unknown } | null)?.country;
        if (alive) setPricing(typeof country === "string" ? resolvePricing(country) : null);
      })
      .catch(() => {
        if (alive) setPricing(null);
      });
    return () => {
      alive = false;
    };
  }, []);

  return pricing;
}

/**
 * The click id of this browser's FIRST partner touch, or null — BR-B2B-002.
 *
 * Read from the `tuggi_attr` cookie, in the browser and never on the server,
 * for a reason that is not style: every page that carries a store CTA is
 * cached by the CDN, and resolving the referrer while rendering would either
 * serve one visitor's click id to the next or make the whole site
 * uncacheable. The server snapshot is therefore null — the bare store URL,
 * which is also what a visitor with no first touch gets — and the link gains
 * the referrer on hydration.
 *
 * `useSyncExternalStore` and not `useState` + `useEffect`: same reason as
 * `usePlatform` above, and the snapshot is a string, so the identity check
 * React runs on every render is stable.
 *
 * AND THE READ ITSELF IS GATED — BR-USUARIO-033, items 2, 3 and 5. Reading a
 * cookie is ACCESS to information on the terminal equipment, which art. 5(3)
 * of the ePrivacy Directive reaches on its own terms; the licence the write
 * had in Brazil does not travel with the tourist to Portugal. So the snapshot
 * that touches `document.cookie` is only installed once the server has said
 * yes (`useAttributionAllowed`), and until then — and forever, in a gated
 * territory without consent — this hook answers null WITHOUT having read
 * anything. Null is the answer a visitor nobody referred already gets, so
 * every caller downstream already handles it: the Play link is the bare store
 * URL and `clickToken` has nothing to put in the pasteboard.
 *
 * THIS IS THE ONLY DOOR, AND THAT IS ITEM 6 BY CONSTRUCTION. Both channels are
 * built from this one value, so there is no second place to keep shut.
 */
export function useAttributionClickId(): string | null {
  const allowed = useAttributionAllowed();
  // Two module-level snapshots and not a closure: `useSyncExternalStore` calls
  // getSnapshot on every render and compares the result, so an unstable
  // identity here loops. These two flip only when the verdict does.
  return useSyncExternalStore(noopSubscribe, allowed ? clientClickId : serverClickId, serverClickId);
}

const clientClickId = (): string | null => readStoredAttribution()?.click_id ?? null;
const serverClickId = (): string | null => null;

const clientSearch = (): string => window.location.search;
const serverSearch = (): string => "";

const serverOrigin = (): ArrivalOrigin | null => null;

/**
 * This load's origin (`arrivalOrigin`, #1370), null in the server snapshot:
 * pages are cached by the CDN, and only the browser knows its referrer. It
 * changes once at most, when an invite page pins its own.
 */
export function useArrivalOrigin(): ArrivalOrigin | null {
  return useSyncExternalStore(subscribeArrivalOrigin, arrivalOrigin, serverOrigin);
}

/**
 * The store links and the store click of this visit (#1060, #1370).
 *
 * `appStoreUrl` carries the App Store campaign (`pt`, `ct`, `mt`) of the
 * visit's origin, and `playOrigin` is what every Play link of the CTA passes
 * to `buildPlayStoreUrl` or `routePlayStoreUrl`, next to the click id. A page
 * that knows its origin better than the address bar passes it (the invite
 * page, `INVITE_ORIGIN`).
 *
 * THE PLAY LINK'S ORIGIN IS GATED, THE `ct` IS NOT — BR-USUARIO-033 items 5
 * and 8. In a gated territory `playOrigin` is null unless the origin switch of
 * the cookie notice is on (`useOriginAllowed`, #1374), so the Play link goes
 * with the click token alone, or bare. The token has its own switch, the
 * attribution's (`useAttributionClickId`): with only the origin on, the link
 * carries the label and no token (item 8.c.iii). Two labels stay
 * outside the gate by the same item 5: the invite's fixed one, which says
 * nothing the `tuggi_invite` of that link does not say (BR-MONETIZACAO-085
 * item 2.e.i), and the App Store `ct`, which never reaches the account. `trackStoreClick` sends the single `click_store`
 * event with the visit's UTM tags. Every store CTA of the site takes all of
 * it from here, so the rule lives in one place.
 *
 * Read on the client, never on the server, for the same reason as
 * `useAttributionClickId`: the pages that carry a store CTA are cached by the
 * CDN. The server snapshot is the bare link, and the origin lands on
 * hydration.
 *
 * Inside a partner page (`DownloadTapScope`) the same tap is also counted on
 * the server, with the same UTM (BR-B2B-068 item 2.f): with or without
 * analytics consent, since the count has no person.
 */
export function useStoreCampaign(fixedOrigin?: ArrivalOrigin): {
  appStoreUrl: string;
  playOrigin: ArrivalOrigin | null;
  trackStoreClick: (store: StoreId, placement: string, extra?: Record<string, string>) => void;
} {
  const search = useSyncExternalStore(noopSubscribe, clientSearch, serverSearch);
  const arrival = useArrivalOrigin();
  const origin = fixedOrigin ?? arrival;
  const originAllowed = useOriginAllowed();
  const playOrigin = origin === INVITE_ORIGIN || originAllowed ? origin : null;
  const tapTarget = useDownloadTapTarget();
  return useMemo(() => {
    const utm = visitUtmOf(search);
    return {
      appStoreUrl: buildAppStoreUrl(origin),
      playOrigin,
      trackStoreClick: (store: StoreId, placement: string, extra?: Record<string, string>) => {
        sendStoreClick({ store, placement, utm, extra });
        if (tapTarget) sendDownloadTap(tapTarget, utm);
      },
    };
  }, [search, origin, playOrigin, tapTarget]);
}

/**
 * Once per click per page LOAD, not once per mount — module state and not a ref.
 *
 * The complement is fired from two call sites on purpose (see the hook below),
 * and a remount of either would otherwise send it again. It is the same defect
 * `captureStartedRef` guards against in `PartnerHero`, one level up: there a
 * piece of state was resetting on every remount and opening a second row.
 *
 * Kept per click id since #1365: an invite page can carry two rows, the
 * partner's earlier first touch the layout completes and the invite's own
 * click, and a single flag let the first one silence the second.
 */
const ipComplementSent = new Set<string>();

function sendIpComplementOnce(clickId: string): void {
  if (ipComplementSent.has(clickId)) return;
  ipComplementSent.add(clickId);
  sendIpComplement(clickId);
}

/**
 * Completes this browser's click row with its IPv4 — BR-B2B-002, contract §4a.
 * The call goes to the `attribution-ip` Edge Function on the app's Supabase
 * (#988), which reads the address from its own edge.
 *
 * FIRE AND FORGET, AND THAT IS THE REQUIREMENT AND NOT A SHORTCUT. There is
 * already a race between the capture and the tourist tapping the store CTA
 * (`CLIPBOARD_WRITE_GRACE_MS` is what it cost), and this request may not join
 * it: nothing awaits it, nothing branches on it, and the empty `catch` is
 * deliberate. `keepalive` lets it outlive the navigation to the store
 * (fetch.spec.whatwg.org, §request); `credentials: 'omit'` because the
 * function decides from the edge header and a cookie would only be a cookie
 * sent to another host for nothing.
 *
 * NOT CONFIGURED IS "DO NOT CALL", NEVER AN ERROR. `attributionIpEndpoint()`
 * answers null without `NEXT_PUBLIC_ATTRIBUTION_IP_ORIGIN`; a tourist must
 * never meet a failure for a host that is not his problem, and the
 * deterministic path does not depend on any of this.
 */
function sendIpComplement(clickId: string): void {
  const endpoint = attributionIpEndpoint();
  if (!endpoint || typeof fetch === "undefined") return;
  void fetch(endpoint, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    // The click id and NOTHING ELSE. The address is read from the edge on the
    // other side; a body that carried one would be the spoof contract §4
    // removed after it moved a partner's commission once.
    body: JSON.stringify({ click_id: clickId }),
    keepalive: true,
    credentials: "omit",
  }).catch(() => {});
}

/**
 * The single owner of that call, and no CTA reimplements it — the same rule
 * `writeClickTokenToClipboard` follows one screen down.
 *
 * IT FIRES FOR THE FIRST CLICK ID FROM EITHER SOURCE, and the second source is
 * the reason this is a hook and not a line inside the capture. `capturedClickId`
 * is what the capture just returned, which covers the tourist who is scanning
 * the QR right now. The echo — `useAttributionClickId`, this browser's
 * `tuggi_attr` — covers everybody captured BEFORE this deploy, whose row would
 * otherwise carry no address for the whole 30 days it lives. The write is
 * write-once on the server, so a browser that ends up sending both is inert.
 *
 * THE CONSENT GATE COMES FOR FREE ON THE ECHO SIDE — BR-USUARIO-033, item 6:
 * `useAttributionClickId` answers null until the server's verdict says yes, so
 * there is no second door to keep shut here. The captured id is the return of a
 * capture the server already allowed. And the function cannot write without
 * that capture: its UPDATE needs the row, and the row is only born behind
 * `attributionGateOf` in `POST /api/attribution`, decided on the server
 * (item 2: a gate decided on the client is a gate the client edits).
 */
export function useAttributionIpComplement(capturedClickId?: string | null): void {
  const storedClickId = useAttributionClickId();
  const clickId = storedClickId ?? capturedClickId ?? null;

  useEffect(() => {
    if (clickId) sendIpComplementOnce(clickId);
  }, [clickId]);
}

/**
 * How long a CTA may wait for the pasteboard before it gives up and navigates.
 *
 * A store button that opens a new tab needs none of it — this page stays alive
 * and the write settles on its own, which is every store button of the site
 * since #1060. It exists for a caller that awaits the write before sending
 * this document away: a clipboard permission prompt that never gets answered
 * would strand the visitor on a spinner instead of taking him to the store.
 */
export const CLIPBOARD_WRITE_GRACE_MS = 300;

/**
 * The iOS half of the attribution: `tuggi_click_<uuid>` into the pasteboard —
 * contract §5, BR-B2B-002.
 *
 * CALL THIS FROM INSIDE THE CLICK HANDLER, never from an effect. WebKit says
 * it in so many words: "A call to clipboard.write or clipboard.writeText
 * outside the scope of a user gesture (such as click or touch event handlers)
 * will result in the immediate rejection of the promise"
 * (webkit.org/blog/10855/async-clipboard-api, consulted 2026-08-18). This ran
 * inside a mount effect until 9a96cfc, so the promise was rejected on every
 * iPhone and swallowed by the empty `catch` on every iPhone: the channel had
 * never worked once, and nothing went red.
 *
 * The write is STARTED synchronously — no `await` before it — because the
 * gesture is spent by the first suspension point.
 *
 * WHY IT IS SAFE WITHOUT A SECOND CONSENT DECISION — BR-USUARIO-033, item 5.
 * Writing to the pasteboard is writing to the device, so it may not happen in
 * a gated territory without consent. It cannot: the gate runs on the server
 * (`attributionGateOf`, `src/lib/consent.ts`) and `useAttributionClickId`
 * answers null unless it said yes — whether the refusal happened at the
 * capture, which plants no `tuggi_attr` cookie, or on a later visit from a
 * gated territory, where the cookie is there and is not read. Either way
 * `clickToken` answers null and there is nothing to write. There is no second
 * door to keep shut, which is item 6's own argument for building it this way.
 *
 * AND NOTHING IS INVENTED WHEN THERE IS NO CLICK. Not the partner id, not the
 * slug: `clickToken` accepts a UUID or nothing, so the app can never read a
 * token that resolves to a row nobody wrote.
 */
export async function writeClickTokenToClipboard(
  clickId: string | null | undefined
): Promise<void> {
  const token = clickToken(clickId);
  if (!token || typeof navigator === "undefined" || !navigator.clipboard?.writeText) return;
  const written = navigator.clipboard.writeText(token).catch(() => {});
  await Promise.race([
    written,
    new Promise((resolve) => setTimeout(resolve, CLIPBOARD_WRITE_GRACE_MS)),
  ]);
}

/**
 * The App Store CTA's half of the attribution, bound to this browser's first
 * touch — the write side of `useAttributionClickId`, and the same single owner.
 *
 * ONE RULE, AND IT FOLLOWS THE DESTINATION AND NOT THE PLATFORM: the CTA whose
 * link is the App Store writes the token, wherever it is on the site and
 * whatever the UA says. The Play badge next to it needs nothing — there the
 * token travels in the `referrer` of `buildPlayStoreUrl`.
 *
 * It reads the destination and not `usePlatform()` for a measured reason: an
 * iPad on iPadOS 13+ asks for the desktop site by default, so the UA sniff
 * calls it "desktop" while the store it can install from is the App Store.
 * Sniffing here would drop that visitor's attribution silently, which is the
 * exact class of defect this card exists to close.
 */
export function useAttributionClipboardWrite(): () => Promise<void> {
  const clickId = useAttributionClickId();
  return () => writeClickTokenToClipboard(clickId);
}

/** Who a capture is for: a partner, an invite as the page shows it, or nobody (the visit, #1370). */
type CaptureOwner = { partner_id: string } | { invite: string } | Record<string, never>;

/**
 * What a capture answered: `clickId` is the click of the owner the body named
 * (or the visit's own id, for a body that named none); `visitId` is the row
 * the route wrote with no owner INSTEAD of the click, in a gated territory
 * with only the origin switch on (BR-USUARIO-033 item 8.c.iii). A `visitId`
 * is never a token: it only gets its IPv4 complement.
 */
interface CaptureAnswer {
  clickId: string | null;
  visitId: string | null;
}

const NOTHING_CAPTURED: CaptureAnswer = Object.freeze({ clickId: null, visitId: null });

/**
 * Records a click and returns its id, or null when it could not be recorded
 * or the route chose not to (consent refused, an invite that is nobody's).
 * `owner` is what the route resolves on the server: the partner of a partner
 * page, the invite of an invite page as the page showed it (#1365), or none,
 * the visit of a load that came from outside the site (#1370).
 *
 * A partner's and a visit's body carry the arrival's UTM and origin; an
 * invite's carries neither, because the route writes the invite's own origin
 * and no UTM (BR-MONETIZACAO-085 item 2.g.i).
 *
 * `keepalive` and a retry, because the failure mode is not theoretical: the
 * tourist opens the page on roaming data and taps the CTA within seconds,
 * and a request still in flight when the document goes away is cancelled by
 * the browser. `keepalive` is what lets it outlive the navigation
 * (fetch.spec.whatwg.org, §request), and the single retry covers the flaky
 * first request of a cell handover. A lost POST is a lost commission, and
 * the old code ignored `response.ok` entirely.
 *
 * 429 is not retried: the answer is "you already wrote enough", and trying
 * again is what the limit exists to stop.
 *
 * The IP is not read here — /api/attribution takes it from the edge header,
 * which is not forgeable by a caller and does not hand every visitor's
 * address to a third party before they consent to anything.
 */
const postCapture = async (owner: CaptureOwner): Promise<CaptureAnswer> => {
  const body = JSON.stringify({
    ...owner,
    user_agent: navigator.userAgent,
    // Sent raw; the route normalises to the primary subtag, so that this
    // side and the app write the same value for the same language.
    language: navigator.language,
    timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    // The UTM of the arrival URL, raw (BR-USUARIO-032 item 1), and the
    // origin of the arrival (#1370): the database normalises both, and
    // absent keys are stored as NULL. The cookie the answer plants never
    // carries them.
    ...("invite" in owner ? {} : { ...visitUtmOf(window.location.search), ...originFieldsOf(arrivalOrigin()) }),
  });

  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const response = await fetch("/api/attribution", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body,
        keepalive: true,
      });

      if (response.status === 429) return NOTHING_CAPTURED;
      if (!response.ok) {
        if (attempt === 0) continue;
        console.warn("Attribution capture refused", response.status);
        return NOTHING_CAPTURED;
      }

      const payload = (await response.json()) as { click_id?: unknown; visit_id?: unknown };
      return {
        clickId: typeof payload?.click_id === "string" ? payload.click_id : null,
        visitId: typeof payload?.visit_id === "string" ? payload.visit_id : null,
      };
    } catch (err) {
      if (attempt === 0) continue;
      console.warn("Attribution capture failed", err);
    }
  }
  return NOTHING_CAPTURED;
}

/** The IPv4 complement of whatever row a capture wrote, owned or not. */
function completeCapturedRow({ clickId, visitId }: CaptureAnswer): void {
  const rowId = clickId ?? visitId;
  if (rowId) sendIpComplementOnce(rowId);
}

/**
 * The visit of this load, when it came from outside the site (#1370, epic
 * #1367): one row with no owner, its origin and its UTM, then its IPv4
 * complement (contract §4a). `claimVisitCapture` answers true once per load,
 * on the first page only, so a soft navigation never writes a row and no load
 * writes two.
 *
 * Called only once `useOriginAllowed` says yes, so in a gated territory
 * without the origin switch the page does not even ask (BR-USUARIO-033 items
 * 5 and 8); the route refuses it on its own as well, because a gate the client
 * keeps is a gate the client edits.
 */
function captureVisitOnce(): void {
  if (!claimVisitCapture()) return;
  void postCapture({}).then(completeCapturedRow);
}

/**
 * The visit capture of every page except the shared links, which decide
 * their own (`pageOwnsItsCapture`; there `usePartnerFirstTouch` or
 * `useInviteClick` runs). Mounted once, in the layout.
 */
export function useVisitCapture(): void {
  const originAllowed = useOriginAllowed();
  useEffect(() => {
    if (originAllowed && !pageOwnsItsCapture(window.location.pathname)) captureVisitOnce();
  }, [originAllowed]);
}

/**
 * The partner's first touch on this page load, and the click id that credits
 * it — BR-B2B-002. The single owner of the capture: `/d/{slug}` (PartnerHero),
 * `/@nome` (the creator page) and `/r/<slug>` (a creator's route, for its
 * author, `RouteStoreBadge`) all call it, so there is one capture rule and one
 * place that can open a row (BR-B2B-037 item 2, BR-B2B-067 item 3,
 * BR-ROTA-005 item 8.a).
 *
 * Returns this browser's stored click id or, on a first visit, the one the
 * capture just returned. Null when there is no partner to credit: the store
 * links built from it are then the bare ones, which is the honest link.
 *
 * The page that mounts it owns the capture of its load (`pageOwnsItsCapture`):
 * with no partner to credit (the internal Tuggi client, a route without an
 * author, `/download` without `?ID=`) it writes the visit instead (#1370).
 *
 * Mount it ONCE per page. The guard is a ref, so two components calling it
 * would each send a capture.
 */
export function usePartnerFirstTouch(partnerId: string | undefined): string | null {
  const storedClickId = useAttributionClickId();
  const [capturedClickId, setCapturedClickId] = useState<string | null>(null);
  /**
   * One capture per page load, not one per mount. The effect below used to
   * gate on a piece of state, which a remount resets: every re-render that
   * remounted this tree opened another row for the same visitor.
   */
  const captureStartedRef = useRef(false);
  /**
   * And the click, once it exists, gets its IPv4 — BR-B2B-002, contract §4.
   *
   * The captured id is passed because this is the ONE place that has it before
   * the cookie is readable: the visitor scanning the QR right now is exactly
   * the one whose commission is at stake, and the global mount in the layout
   * only ever sees the echo. Fire-and-forget, once per page load, and it never
   * touches the path to the store.
   */
  useAttributionIpComplement(capturedClickId);

  /**
   * FIRST TOUCH, AND ONLY THE FIRST — BR-B2B-002.
   *
   * A browser that already carries `tuggi_attr` keeps the partner it arrived
   * with: the second QR does not overwrite it, does not open a second row, and
   * the store link this page builds still names the first partner. Without
   * this the site implemented last touch, which is the opposite of the rule.
   */
  const originAllowed = useOriginAllowed();

  useEffect(() => {
    if (storedClickId) return;
    // The internal Tuggi client refers nobody, and a malformed id can never
    // match an install: neither is worth a partner's row. The load writes its
    // visit instead, in the effect below.
    if (!isAttributablePartnerId(partnerId)) return;
    // AND IT DOES NOT WAIT FOR THE CONSENT VERDICT — BR-USUARIO-033. Since
    // that verdict gates the READ of `tuggi_attr` (`useAttributionClickId`),
    // `storedClickId` is null for one same-origin round trip on every load,
    // and a visitor who already holds a first touch therefore sends one POST
    // he used to skip. The route answers it from his own cookie without
    // writing a row. Holding the capture until the verdict instead was tried
    // and reverted: it put that round trip in FRONT of the capture of a
    // first-touch visitor, which is the tourist who just scanned the QR and
    // the one whose commission is actually at stake. The gate loses nothing by
    // this — the server refuses the POST on its own (`attributionGateOf`, and
    // it runs before anything else), so a refused visit still gets no row, no
    // cookie and no click id.
    //
    // With only the origin switch on (BR-USUARIO-033 item 8.c.iii) the route
    // writes a visit with no owner instead and answers its id as `visitId`,
    // never as the click: it gets its IPv4 and nothing else, so no token
    // reaches the Play link nor the clipboard.
    if (captureStartedRef.current) return;
    captureStartedRef.current = true;
    spendPageLoadCapture();
    postCapture({ partner_id: partnerId }).then((answer) => {
      setCapturedClickId(answer.clickId);
      if (answer.visitId) sendIpComplementOnce(answer.visitId);
    });
  }, [partnerId, storedClickId]);

  // The visit of a page with no partner to credit, when it came from outside.
  // Unlike the partner's capture it WAITS for the verdict: in a gated
  // territory there is no visit row without the origin switch (BR-USUARIO-033
  // items 5 and 8), and the partner's commission is not at stake here. The
  // verdict that opens it is the one that already read `tuggi_attr`, so a
  // visitor carrying a first touch writes no visit, as before.
  useEffect(() => {
    if (originAllowed && !storedClickId && !isAttributablePartnerId(partnerId)) captureVisitOnce();
  }, [originAllowed, partnerId, storedClickId]);

  return storedClickId ?? capturedClickId;
}

/**
 * The click of an invite page, BR-B2B-037 item 6.b (#1365, epic #1362): one
 * row whose owner the route resolves from the invite as the page shows it (the
 * @ or the code), then the IPv4 complement of that row (contract §4a). It is
 * what lets the app suggest the @ to a friend who installed without pasting it.
 *
 * NOT `usePartnerFirstTouch`, and it does not read `useAttributionClickId`:
 * the invite neither reads nor writes `tuggi_attr`, and a visitor who already
 * carries a partner's first touch still gets the invite's click, because one
 * opening does one thing (item 6.c). The consent gate is the route's, decided
 * on the server before anything else, as for the partner: with only the
 * origin switch on, in a gated territory, the route writes a visit with no
 * owner instead (BR-USUARIO-033 item 8.c.iii), and its id gets the same IPv4
 * complement.
 *
 * Mount it ONCE per page: the guard is a ref.
 */
export function useInviteClick(invite: string | undefined): void {
  const startedRef = useRef(false);
  useEffect(() => {
    // The page is an invite's whatever its path reads as (`/@nome`), so the
    // store links of the whole load carry the invite's origin (#1370).
    pinArrivalOrigin(INVITE_ORIGIN);
    if (!invite || startedRef.current) return;
    startedRef.current = true;
    spendPageLoadCapture();
    void postCapture({ invite }).then(completeCapturedRow);
  }, [invite]);
}
