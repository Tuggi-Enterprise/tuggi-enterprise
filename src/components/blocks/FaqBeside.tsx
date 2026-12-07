import type { ReactNode } from "react";

/**
 * A column beside the questions (#1476; operator's adjustment 1 on #1474, and
 * the same ask for the creators page on 2026-12-07): at 1440 px the column on
 * the left and the questions on the right, aligned by the top; at 390 px the
 * column first, the questions after. With no column the questions take the row.
 *
 * `faq` is a `FaqSection` with `embedded`. The home and the creators page both
 * set their row here, so the two pages cannot drift into two layouts.
 */
export function FaqBeside({ block, faq, children }: { block: string; faq: ReactNode; children?: ReactNode }) {
  return (
    <section data-block={block} className="border-t border-gray-100 bg-white py-16 lg:py-24">
      <div className={`page-shell grid grid-cols-1 items-start gap-14 ${children ? "lg:grid-cols-2 lg:gap-16" : ""}`}>
        {children}
        {faq}
      </div>
    </section>
  );
}
