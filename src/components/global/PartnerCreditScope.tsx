"use client";

import { createContext, useContext, useMemo, type ReactNode } from "react";
import { usePartnerFirstTouch } from "@/lib/conversionHooks";

/** The partner a part of a page credits, and the click id that credits it. */
export interface PartnerCredit {
  partnerId: string;
  /** This browser's first touch, or the one the capture just returned; null when the gate refused it. */
  clickId: string | null;
  /** Where a download button sends a computer: the partner's own page, with its QR. */
  desktopHref: string;
  /** The `placement` of `click_store` for every store button inside. */
  placement: string;
}

const PartnerCreditContext = createContext<PartnerCredit | null>(null);

/**
 * A page that is not the partner's own but downloads for the partner: the
 * route page of a creator (#1489, BR-B2B-067 item 3). It captures the first
 * touch with the same hook as `/@nome` and `/d/{slug}` (`usePartnerFirstTouch`,
 * BR-B2B-002), once per page, and hands the click id to every store button
 * inside (`AppDownloadButton`, `StickyCta`), so the Play referrer and the
 * pasteboard carry the click that credits this partner (BR-B2B-042 item 3:
 * the deterministic click comes first).
 *
 * The page's load is spent by this capture, which runs on mount, before the
 * layout's visit capture can run: that one waits for the gate's verdict, so
 * one load never writes two rows.
 */
export function PartnerCreditScope({
  partnerId,
  desktopHref,
  placement,
  children,
}: {
  partnerId: string;
  desktopHref: string;
  placement: string;
  children: ReactNode;
}) {
  const clickId = usePartnerFirstTouch(partnerId);
  const credit = useMemo(
    () => ({ partnerId, clickId, desktopHref, placement }),
    [partnerId, clickId, desktopHref, placement]
  );
  return <PartnerCreditContext.Provider value={credit}>{children}</PartnerCreditContext.Provider>;
}

/** The partner this part of the page credits, or null on every other page. */
export function usePartnerCredit(): PartnerCredit | null {
  return useContext(PartnerCreditContext);
}
