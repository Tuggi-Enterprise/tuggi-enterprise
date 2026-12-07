import { useTranslations } from "next-intl";
import { AudioSampleGrid, type AudioSample } from "./AudioSampleGrid";
import { DownloadCta } from "./DownloadCta";
import { AUDIO_SAMPLE_FILES, storyOf } from "@/lib/audio-samples";

/**
 * "Hear what it's like" (spec-site-home-e-criadores-2026-12 §4, row 4; #1476):
 * the second listen, with the button right under it. The three samples and
 * their order are `src/lib/audio-samples.ts`'s; this block plays the story of
 * each, never the directional cue, as the home always did (#213).
 */
export function HomeSamples() {
  const t = useTranslations("Home.Samples");
  const tm = useTranslations("Home");
  const ts = useTranslations("AudioSample");

  const samples: AudioSample[] = AUDIO_SAMPLE_FILES.map((file) => {
    const clips = [storyOf(file)] as const;
    return {
      ...file,
      clips,
      placeName: ts(`${file.id}Name`),
      city: ts(`${file.id}City`),
      tags: clips.map((clip) => clip.part),
    };
  });

  return (
    <section data-block="samples" className="border-t border-gray-100 bg-white pt-16 lg:pt-24">
      <div className="page-shell text-center">
        <div className="mx-auto max-w-3xl">
          <h2 className="mb-3 text-3xl font-extrabold tracking-tight text-tuggi-dark sm:text-4xl">{t("title")}</h2>
          <p className="mb-10 text-lg text-tuggi-slate">{t("lead")}</p>
        </div>
        <AudioSampleGrid samples={samples} />
        <div className="mt-10 flex flex-col items-center gap-2.5">
          <DownloadCta placement="home_samples" className="w-full justify-center sm:w-auto" />
          <p className="text-sm font-medium text-tuggi-slate">{tm("micro")}</p>
        </div>
      </div>
    </section>
  );
}
