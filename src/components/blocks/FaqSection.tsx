"use client";

import { useTranslations } from "next-intl";
import { ChevronDown } from "lucide-react";
import { sendGAEvent } from "@next/third-parties/google";
import { PRODUCT_FACTS } from "@/lib/product-facts";
import { Link } from "@/i18n/routing";
import type { StaticAppPathname } from "@/i18n/pathnames";

/**
 * FAQ driven by a next-intl namespace with enumerated keys: `title`,
 * `q1..qN`, `a1..aN`. Pair it with a FAQPage JSON-LD built from the same keys
 * (see drive/page.tsx and page.tsx) for AI and search citation.
 *
 * Each question is a native `<details>` (#1476, operator on #1474): the answer
 * is in the served HTML, open or closed, it opens from the keyboard without a
 * line of script, and the browser's find-in-page opens it on a match.
 *
 * `analyticsId` is opt-in (#306): opening a question sends `faq_open`, closing
 * does not. `linkHref` is where an answer's `<link>` tag points, when one has it.
 * `embedded` drops the section frame, for a page that sets the FAQ inside its
 * own column (the home, beside the routes).
 */
export function FaqSection({
  namespace,
  count,
  analyticsId,
  linkHref,
  embedded = false,
}: {
  namespace: string;
  count: number;
  analyticsId?: string;
  linkHref?: StaticAppPathname;
  embedded?: boolean;
}) {
  const t = useTranslations(namespace);
  const items = Array.from({ length: count }, (_, i) => i + 1);

  const list = (
    <div className="flex flex-col gap-4">
      {items.map((i) => (
        <details
          key={i}
          onToggle={(event) => {
            // Opening is the signal; closing is not. A question nobody opens
            // comes off the list, and the most opened one moves up.
            if (analyticsId && event.currentTarget.open) {
              sendGAEvent({ event: "faq_open", analytics_id: analyticsId, question: i });
            }
          }}
          className="group rounded-2xl border border-gray-200 bg-white transition-colors open:border-tuggi-primary/40 open:bg-tuggi-bg hover:border-tuggi-primary/20"
        >
          <summary className="flex min-h-11 w-full cursor-pointer list-none items-center justify-between gap-4 rounded-2xl px-6 py-5 text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-tuggi-primary-text focus-visible:ring-offset-2 [&::-webkit-details-marker]:hidden">
            <span className="text-base font-bold leading-snug text-tuggi-dark">{t(`q${i}`)}</span>
            <ChevronDown
              aria-hidden="true"
              className="h-5 w-5 flex-shrink-0 text-tuggi-primary-text transition-transform duration-200 group-open:rotate-180 motion-reduce:transition-none"
            />
          </summary>
          <p className="px-6 pb-5 text-sm leading-relaxed text-slate-600">
            {t.rich(`a${i}`, {
              ...PRODUCT_FACTS,
              link: (chunks) =>
                linkHref ? (
                  <Link
                    href={linkHref}
                    className="font-semibold text-tuggi-primary-text underline underline-offset-2"
                  >
                    {chunks}
                  </Link>
                ) : (
                  chunks
                ),
            })}
          </p>
        </details>
      ))}
    </div>
  );

  if (embedded) {
    return (
      <div data-block="faq">
        <h2 className="mb-8 text-3xl font-extrabold tracking-tight text-tuggi-dark sm:text-4xl">{t("title")}</h2>
        {list}
      </div>
    );
  }

  return (
    <section data-block="faq" className="border-t border-gray-100 bg-white py-24">
      <div className="mx-auto max-w-3xl px-4 sm:px-6 lg:px-8">
        <h2 className="mb-12 text-center text-3xl font-extrabold tracking-tight text-tuggi-dark sm:text-4xl">
          {t("title")}
        </h2>
        {list}
      </div>
    </section>
  );
}
