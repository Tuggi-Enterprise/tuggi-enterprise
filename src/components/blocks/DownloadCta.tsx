import Image from "next/image";
import { useTranslations } from "next-intl";
import { Download } from "lucide-react";
import { AppDownloadButton } from "./AppDownloadButton";
import { cn } from "@/lib/utils";

/**
 * The one download button of a page (spec-site-home-e-criadores-2026-12 §2).
 *
 * A wrapper around `AppDownloadButton`, which keeps its route: the right store
 * on a phone, `/d/tuggi` on a computer or without JavaScript. Brand orange with
 * white ink (DS-COR-002), 56 px tall, full width below 640 px. From 1024 px a QR
 * code sits next to it: the same destination, finished on the phone, not a
 * second button.
 *
 * `placement` is what `click_store` reports, so each of the page's buttons is
 * told apart in GA4 (spec §9, item 2).
 */
export function DownloadCta({
  placement,
  label,
  qr = false,
  surface = "light",
  className,
}: {
  placement: string;
  /** Visible label. Defaults to "Download the app"; the creators page passes its own. */
  label?: string;
  qr?: boolean;
  surface?: "light" | "dark";
  className?: string;
}) {
  const t = useTranslations("DownloadCta");
  return (
    <div className={cn("flex flex-wrap items-center gap-4", className)}>
      <AppDownloadButton
        placement={placement}
        className={cn(
          "inline-flex min-h-14 w-full sm:w-auto items-center justify-center gap-2.5 rounded-xl bg-tuggi-secondary px-8 text-lg font-bold text-white shadow-md transition-all hover:bg-tuggi-secondary-hover hover:shadow-lg active:scale-95 motion-reduce:active:scale-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-2",
          surface === "dark"
            ? "focus-visible:ring-white focus-visible:ring-offset-tuggi-dark"
            : "focus-visible:ring-tuggi-dark",
        )}
      >
        <Download className="h-5 w-5" aria-hidden="true" />
        {label ?? t("label")}
      </AppDownloadButton>
      {qr && (
        <div
          className={cn(
            "hidden lg:flex items-center gap-3 rounded-xl p-2 pr-4",
            surface === "dark" ? "bg-white/10" : "border border-gray-200 bg-white",
          )}
        >
          <Image
            src="/images/qr-download.svg"
            alt={t("qrAlt")}
            width={56}
            height={56}
            className="h-14 w-14 rounded-md bg-white p-1"
          />
          <p
            className={cn(
              "max-w-[13rem] text-sm font-medium leading-snug",
              surface === "dark" ? "text-slate-300" : "text-tuggi-slate",
            )}
          >
            {t("qr")}
          </p>
        </div>
      )}
    </div>
  );
}
