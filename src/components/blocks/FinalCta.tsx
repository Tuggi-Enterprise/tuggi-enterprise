import type { ReactNode } from "react";
import { DownloadCta } from "./DownloadCta";

/**
 * The last chance for the page's one button (spec-site-home-e-criadores-2026-12
 * §4 row 8 and §5 row 9): a dark card with a title, a sentence, the button and
 * the QR. Shared by the home and the creators page; each passes its own text
 * and, on the creators page, its own label.
 */
export function FinalCta({
  title,
  body,
  micro,
  placement,
  label,
  children,
}: {
  title: string;
  body: string;
  micro: string;
  placement: string;
  label?: string;
  /** Rendered under the card, inside the same section (the home's door to the creators page). */
  children?: ReactNode;
}) {
  return (
    <section data-block="final-cta" className="bg-tuggi-bg py-14 lg:py-20">
      <div className="page-shell">
        <div className="relative overflow-hidden rounded-3xl bg-tuggi-dark px-6 py-12 sm:px-12 lg:px-16 lg:py-16">
          <div
            aria-hidden="true"
            className="absolute inset-0 opacity-10"
            style={{
              backgroundImage: "radial-gradient(var(--color-tuggi-slate) 1px, transparent 1px)",
              backgroundSize: "30px 30px",
            }}
          />
          <div className="relative flex flex-col gap-8 lg:flex-row lg:items-center lg:justify-between">
            <div className="max-w-xl">
              <h2 className="mb-3 text-3xl font-extrabold tracking-tight text-white sm:text-4xl">{title}</h2>
              <p className="text-lg leading-relaxed text-slate-300">{body}</p>
            </div>
            <div className="flex flex-col items-stretch gap-3 sm:items-start lg:items-end">
              <DownloadCta placement={placement} label={label} qr surface="dark" />
              <p className="text-sm font-medium text-slate-300">{micro}</p>
            </div>
          </div>
        </div>
        {children}
      </div>
    </section>
  );
}
