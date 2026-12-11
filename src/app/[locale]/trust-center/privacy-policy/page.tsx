import { getTranslations, setRequestLocale } from "next-intl/server";
import { Metadata } from "next";
import { Link } from "@/i18n/routing";
import { buildAlternates, buildOpenGraph, buildTwitterCard, defaultRobots } from "@/lib/seo";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "Metadata" });

  const title = t("privacyTitle");
  const description = t("privacyDescription");

  return {
    title,
    description,
    alternates: buildAlternates(locale, "trust-center/privacy-policy"),
    robots: defaultRobots,
    openGraph: buildOpenGraph({ title, description, locale, pagePath: "trust-center/privacy-policy" }),
    twitter: buildTwitterCard({ title, description }),
  };
}

export default async function PrivacyPolicyPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations({ locale, namespace: "Legal.Privacy" });

  return (
    <article className="prose prose-slate max-w-none prose-headings:text-tuggi-dark prose-p:text-slate-600 prose-strong:text-tuggi-dark prose-a:text-tuggi-primary-text">
      <h1>{t("title")}</h1>
      <p className="text-sm font-semibold tracking-wider uppercase text-tuggi-slate !mb-8 border-b border-gray-100 pb-4">
        {t("lastUpdated")}
      </p>

      <p>{t("intro")}</p>

      <section>
        <h2>{t("s1Title")}</h2>
        <p>{t("s1Intro")}</p>
        <ul>
          <li>{t.rich("s1Item1", { strong: (chunks) => <strong>{chunks}</strong> })}</li>
          <li>{t.rich("s1Item2", { strong: (chunks) => <strong>{chunks}</strong> })}</li>
          <li>{t.rich("s1Item3", { strong: (chunks) => <strong>{chunks}</strong> })}</li>
          {/* The fourth category, and it ships in the same release as the field
              that collects it — BR-USUARIO-028 item 1: a surface does not
              collect a category the published policy does not declare. What it
              has to say is fixed by BR-USUARIO-029 block (A): the purpose, the
              two channels (the phone call included), the limit of the cycle and
              the way out. Card #294. */}
          <li>{t.rich("s1Item4", { strong: (chunks) => <strong>{chunks}</strong> })}</li>
          {/* One item per surface, not one item per subject — BR-USUARIO-028
              item 6, corollary. `s1Item4` above used to open with "the
              partnerships form" and was therefore read as covering all three
              public collections; its scope is now the form on the partnerships
              page of this site, which is what keeps the city/IP negative and
              the 4-attempts cycle of BR-USUARIO-029 attached to the only
              collection they are true for.

              `s1Item5` and `s1Item6` are the CMS proposal form
              (BR-USUARIO-030: the two blocks of data, the four purposes, the
              hashed address of the public door, and the destination of the
              story). `s1Item7` is the acceptance trail (BR-USUARIO-031: the IP
              is kept as it is, and the purpose is probatory).

              `/contact` posts to the same route and is still undeclared — it
              waits on a purpose from `produto` — card #344 names it as the
              next card, and it takes the next free number, `s1Item14`
              (`s1Item9` went to the date of birth, card #722, and `s1Item10`
              to `s1Item13` to the measurement trackers, card #818). */}
          <li>{t.rich("s1Item5", { strong: (chunks) => <strong>{chunks}</strong> })}</li>
          <li>{t.rich("s1Item6", { strong: (chunks) => <strong>{chunks}</strong> })}</li>
          <li>{t.rich("s1Item7", { strong: (chunks) => <strong>{chunks}</strong> })}</li>
          {/* `s1Item16` is the in-app request of the partner without a venue,
              card #1140: BR-USUARIO-052 item 4 (closed field list, purposes in
              4.f) and BR-B2B-066 items 5 and 9 (acceptance on the Portal Locais,
              the document never public, the approved record outliving the account). */}
          <li>{t.rich("s1Item16", { strong: (chunks) => <strong>{chunks}</strong> })}</li>
          {/* `s1Item18` is the partner's name and WhatsApp button on itineraries and
              the @ page (BR-B2B-066 item 13.d, #1322), and the tour guide profile in the
              app's "Parceiros" tab, cards #1177 to #1180: BR-B2B-064 items 4, 5 and 11
              and its privacy edge case (fields shown, meeting point, consent). */}
          <li>{t.rich("s1Item18", { strong: (chunks) => <strong>{chunks}</strong> })}</li>
          {/* `s1Item8` is the partner attribution capture — card #443, and the
              surface is the partner page (`PartnerHero`, `/download` and
              `/d/[slug]`), not a form. What it declares is measured, not
              estimated: the row in `drive.click_fingerprints`
              (`src/app/api/attribution/route.ts` — IP from the edge, user
              agent, language, timezone, partner and time), the first-party
              cookie `tuggi_attr` of 30 days
              (`ATTRIBUTION_COOKIE_MAX_AGE_SECONDS`, derived from
              `ATTRIBUTION_RETENTION_DAYS`), and the retention of
              `drive.cleanup_stale_fingerprints`: IP and user agent nulled at
              48 h, row gone at 30 days, from the daily pg_cron job. The
              transmission to Google rides in section 3, because that is the
              section a reader goes to for third parties.

              THE ITEM ALSO CARRIES THE GATE, because without it the first
              sentence is false for most of the world. BR-USUARIO-033 item 1:
              the capture runs unasked only in Brazil and the United States,
              and everywhere else it waits for the consent flag
              (`attributionGateOf`) — so the item says the record is created
              only after the visitor accepts, and that until then there is
              neither row nor cookie. The undetermined territory is gated too
              (item 2), which is the safe side of what this text announces.
              BR-USUARIO-032 items 1, 3 and 6 still declare 90 days; that is
              `produto`'s to move, and it does not hold this page. */}
          <li>{t.rich("s1Item8", { strong: (chunks) => <strong>{chunks}</strong> })}</li>
          {/* `s1Item21` is the invite page's click (#1365, BR-USUARIO-032 items 1 and 2.e,
              BR-MONETIZACAO-085 item 2.g): same table and gate as `s1Item8`, but its own
              surface and purpose, so its own item. No campaign, no cookie, and no
              `tuggi_click_` in the Play link (085 item 2.e.i), so it says nothing about
              section 3. */}
          <li>{t.rich("s1Item21", { strong: (chunks) => <strong>{chunks}</strong> })}</li>
          {/* `s1Item22` is the visit to any page of the site and the install origin kept
              on the account (#1371, epic #1367): BR-USUARIO-032 items 1, 2.f, 3, 4 and 5,
              BR-USUARIO-033 items 5 and 8. In a gated territory the visit is not recorded
              even with consent and the Play link goes without the origin label; the App
              Store `ct` is outside the gate. The `ct` sentence left `s1Item8` because the
              `ct` is now the origin, not the campaign. No legal basis named, like
              `s1Item8` and `s1Item21`. */}
          <li>{t.rich("s1Item22", { strong: (chunks) => <strong>{chunks}</strong> })}</li>
          {/* `s1Item9` is the date of birth of the demographic collection —
              card #722, and the transparency BR-USUARIO-043 item 7.d.iv
              charges before the merge of #744 (LGPD Art. 14, §6). What it has
              to say is fixed, not chosen: the category, the two purposes of
              item 7.d.i (check the minimum age for entering the standings, and
              derive the age range that composes the demography of item 4) and
              the 14-year cut.

              THE CUT IS A CONDITION OF THE STANDINGS, NOT OF THE ACCOUNT —
              item 7.b: whoever declares less than 14 keeps everything else,
              and no surface states that Tuggi has a minimum age of use. The
              item also carries the minimisation of item 7.c (the date is not
              shown to another traveller, does not segment any commercial
              condition, and is not what the production decision reads) and the
              optionality of item 2, whose only exception is entry to the
              standings (item 2a). No parental consent is mentioned on purpose:
              the base is the holder's own consent (item 7.d.ii), and the cut
              at 14 sits above the child of Art. 14, §1.

              Of the other six fields of the collection only spoken languages
              is declared here (`s1Item15` below); the other five are
              pre-existing debt, not this card. */}
          <li>{t.rich("s1Item9", { strong: (chunks) => <strong>{chunks}</strong> })}</li>
          {/* `s1Item15` is the spoken languages of the same collection — card
              #1002, BR-USUARIO-043 item 4 (third purpose, 2026-10-22): the
              language the person uses in the app or declared in the profile
              is counted, per language, in the partner's cycle report
              (BR-B2B-059 item 7). The item names the two purposes it serves
              (the audience picture of item 4, and that count), and what the
              owner never sees: the person, the country, the nationality. It
              does not close the count with "and no other", because campaign
              segmentation (item 4, second purpose) is declared elsewhere
              (`s1Item14`) and is not this field's story. No "tourists"
              (BR-B2B-059 item 9). */}
          <li>{t.rich("s1Item15", { strong: (chunks) => <strong>{chunks}</strong> })}</li>
          {/* `s1Item17` is the eighth field of the same collection, card #1165,
              BR-USUARIO-043 item 10.a and item 12: the "Do you live in X?"
              question, what Yes and No store, the start place and class of each
              trip, the purpose, and that the name comes from the OS geocoder,
              which receives the coordinate (Apple CLGeocoder and Android
              Geocoder both hit the network). The recipient is also named in
              `s3Item2`, and the legal basis of the use in `s2Item2`
              (BR-USUARIO-049 items 1.i, 5 and 6). */}
          <li>{t.rich("s1Item17", { strong: (chunks) => <strong>{chunks}</strong> })}</li>
          {/* `s1Item20` is the upcoming trips and the place the person would love to visit
              (BR-USUARIO-055 items 1, 6, 8 and 11; BR-USUARIO-041, amendments of 2026-11-23 and
              2026-11-24, card #1286). The phone, the contact email and the reminder channels
              join this item with #1234. */}
          <li>{t.rich("s1Item20", { strong: (chunks) => <strong>{chunks}</strong> })}</li>
          {/* `s1Item23` is the logbook's "write with help" draft sent to Gemini (#1394,
              BR-ROTA-009 item 2.a) and `s1Item24` the dictation through the phone's own speech
              service (#1395). Card #1398: the third-party AI notice lives here, in the terms
              (`licenseItem7`) and in the creator term, never on the app screen (operator,
              2026-12-02). No claim about model training until the operator confirms it. */}
          <li>{t.rich("s1Item23", { strong: (chunks) => <strong>{chunks}</strong> })}</li>
          <li>{t.rich("s1Item24", { strong: (chunks) => <strong>{chunks}</strong> })}</li>
          {/* `s1Item27` is the measured listen of creator and venue narrations (BR-AUDIO-033,
              #1524): BR-AUDIO-033 item 8 asks for the purpose declared here before the first row is
              written. The purpose never says fund, payout or earnings per minute (BR-B2B-078
              item 5). The 13-month keep is a placeholder until the `data` card writes the term. */}
          <li>{t.rich("s1Item27", { strong: (chunks) => <strong>{chunks}</strong> })}</li>
          {/* `s1Item14` is the email to the tourist, card #959, BR-COMUNICACAO-020:
              it sits before `s1Item10` so "the three items below" there stays true. */}
          <li>{t.rich("s1Item14", { strong: (chunks) => <strong>{chunks}</strong> })}</li>
          {/* `s1Item19` is the partner's message (BR-B2B-072 item 7, BR-COMUNICACAO-026), the item
              `s1Item14` points to by name; before `s1Item10` for the same reason. */}
          <li>{t.rich("s1Item19", { strong: (chunks) => <strong>{chunks}</strong> })}</li>
          {/* `s1Item10` to `s1Item13` are the measurement trackers behind the
              consent banner — card #818, BR-USUARIO-028 item 1: the policy names
              each tool, the banner links here (the `cookies` anchor below is
              what `CookieBanner` points at; the portal has `portal-measurement`), and
              section 5 says how to take the answer back. */}
          <li id="cookies">{t.rich("s1Item10", { strong: (chunks) => <strong>{chunks}</strong> })}</li>
          <li>{t.rich("s1Item11", { strong: (chunks) => <strong>{chunks}</strong> })}</li>
          <li>{t.rich("s1Item12", { strong: (chunks) => <strong>{chunks}</strong> })}</li>
          <li>{t.rich("s1Item13", { strong: (chunks) => <strong>{chunks}</strong> })}</li>
          {/* `s1Item25` is the Portal Locais measurement, GA4 for every visitor by legitimate
              interest with the way out in the portal footer (BR-B2B-076 items 1 to 8, #1510);
              `s1Item26` the reminder of the unfinished sign-up (BR-B2B-077 items 2, 3, 5 and 7,
              #1512). Both after `s1Item13`, so the "three items below" of `s1Item10` (site only
              now) stays true. `portal-measurement` is the anchor the portal should link to. */}
          <li id="portal-measurement">{t.rich("s1Item25", { strong: (chunks) => <strong>{chunks}</strong> })}</li>
          <li>{t.rich("s1Item26", { strong: (chunks) => <strong>{chunks}</strong> })}</li>
        </ul>
      </section>

      <section>
        <h2>{t("s2Title")}</h2>
        <ul>
          <li>{t.rich("s2Item1", { strong: (chunks) => <strong>{chunks}</strong> })}</li>
          <li>{t.rich("s2Item2", { strong: (chunks) => <strong>{chunks}</strong> })}</li>
          {/* BR-USUARIO-049 item 1.h (#1049): the last recorded position picks what
              the suggestion notifications bring. Declared before the cron that
              starts the use enters the database (item 1: same release). */}
          <li>{t.rich("s2Item3", { strong: (chunks) => <strong>{chunks}</strong> })}</li>
        </ul>
      </section>

      <section>
        <h2>{t("s3Title")}</h2>
        <ul>
          <li>{t.rich("s3Item1", { strong: (chunks) => <strong>{chunks}</strong> })}</li>
          {/* `s3Item2` used to say we share data ONLY with infrastructure
              providers. That absolute stopped being true the moment the
              `click_id` started riding in the Play Store link, so it now names
              its own scope inside the clause — the #304 lesson: a negative in
              this policy is read as speaking for the whole domain. */}
          <li>{t("s3Item2")}</li>
          <li>{t.rich("s3Item3", { strong: (chunks) => <strong>{chunks}</strong> })}</li>
          <li>{t.rich("s3Item4", { strong: (chunks) => <strong>{chunks}</strong> })}</li>
          <li>{t.rich("s3Item5", { strong: (chunks) => <strong>{chunks}</strong> })}</li>
          {/* `s3Item6` is the app's remarketing partners, card #1131,
              BR-USUARIO-053 item 1 (closed list: Google Ads via GA4, Meta SDK)
              and BR-USUARIO-041 items 3 and 4. A new partner lands here first. */}
          <li>{t.rich("s3Item6", { strong: (chunks) => <strong>{chunks}</strong> })}</li>
        </ul>
      </section>

      <section>
        <h2>{t("s4Title")}</h2>
        <ul>
          <li>{t("s4Item1")}</li>
          <li>{t("s4Item2")}</li>
        </ul>
      </section>

      <section>
        <h2>{t("s5Title")}</h2>
        <p>{t("s5Intro")}</p>
        <ul>
          <li>{t("s5Item1")}</li>
          <li>{t("s5Item2")}</li>
          <li>
            {t.rich("s5ItemO1", { strong: (chunks) => <strong>{chunks}</strong> })}
            <Link href="/trust-center/data-deletion">{t("s5ItemO2")}</Link>
            {t("s5ItemO3")}
          </li>
          {/* BR-USUARIO-029 item 6: whoever left a contact in a form on this
              site never had an account, so there is nothing for
              /trust-center/data-deletion to delete — and until this item the
              page pointed there and nowhere else. One key for the address, used
              as both the label and the href, so the two cannot drift apart. */}
          <li>
            {t.rich("s5ItemLead1", { strong: (chunks) => <strong>{chunks}</strong> })}
            <a href={`mailto:${t("s5ItemLeadEmail")}`}>{t("s5ItemLeadEmail")}</a>
            {t("s5ItemLead2")}
          </li>
          {/* BR-USUARIO-030 item 7 and BR-USUARIO-031 item 6: the way out of
              the proposal form is the same address as the item above — one
              owner for it, `s5ItemLeadEmail`, so a new mailbox cannot be
              introduced by copy — and its reach is smaller. Removal reaches
              what the partnership under way does not need; the acceptance
              trail of a signed contract stays, and `s5ItemPartner2` says so
              without the "all your data will be erased" euphemism that
              BR-USUARIO-031 item 6 forbids. */}
          <li>
            {t.rich("s5ItemPartner1", { strong: (chunks) => <strong>{chunks}</strong> })}
            <a href={`mailto:${t("s5ItemLeadEmail")}`}>{t("s5ItemLeadEmail")}</a>
            {t("s5ItemPartner2")}
          </li>
          <li>{t.rich("s5ItemCookies", { strong: (chunks) => <strong>{chunks}</strong> })}</li>
          <li>{t.rich("s5ItemEmail", { strong: (chunks) => <strong>{chunks}</strong> })}</li>
        </ul>
      </section>

      <section>
        <h2>{t("s6Title")}</h2>
        <p>
          {t("s6P1")}
          <Link href="/contact">{t("s6P2")}</Link>
          {t("s6P3")}
        </p>
      </section>

      <section>
        <h2>{t("s7Title")}</h2>
        <p>{t("s7Text")}</p>
      </section>
    </article>
  );
}
