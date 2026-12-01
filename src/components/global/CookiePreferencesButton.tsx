"use client";

import { useTranslations } from "next-intl";
import { openCookiePreferences } from "@/components/global/CookieBanner";

/**
 * "Cookie preferences" in the footer: the permanent way back to the choice,
 * BR-USUARIO-033 item 9 and BR-USUARIO-028 item 1, and the door the privacy
 * policy points at (`s5ItemCookies`). It opens the cookie notice on its
 * switches, each in the stored state, with the focus on the first one;
 * switching one off costs the same gesture that switched it on, and leaves the
 * others alone. No reload and nothing forgotten until the visitor saves.
 */
export const CookiePreferencesButton = ({ className }: { className: string }) => {
  const t = useTranslations("Footer");
  return (
    <button type="button" onClick={(event) => openCookiePreferences(event.currentTarget)} className={className}>
      {t("cookiePreferences")}
    </button>
  );
};
