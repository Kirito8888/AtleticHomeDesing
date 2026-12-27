import { PageHeader } from "@/components/page-header";
import { type CompareOption, ThrowVideoCompare } from "@/components/training/throw-video-compare";
import { pageUser } from "@/lib/auth/page";
import { formatDate, formatNum, TECHNICAL_EVENT_LABEL } from "@/lib/format";
import { THROW_KIND_LABEL } from "@/lib/training/throw-count";
import { comparableVideos } from "@/lib/training/throw-video-service";

export const metadata = { title: "Comparar vídeos · Atlenza" };

/** v3.17 V2 · Dos vídeos propios a la vez, alineados en la suelta. Solo la dueña; la comparación no se guarda. */
export default async function CompareVideosPage({ searchParams }: PageProps<"/training/videos">) {
  const user = await pageUser();
  const { a } = await searchParams;
  const options: CompareOption[] = (await comparableVideos(user.id)).map((v) => {
    const implement = `${TECHNICAL_EVENT_LABEL[v.event] ?? v.event}${v.weightG ? ` ${formatNum(v.weightG)} g` : ""}`;
    const mark = v.order === null ? "sin intento" : v.isFoul ? "nulo" : v.markM != null ? `${formatNum(v.markM, 2)} m` : "sin marca";
    const label = [formatDate(v.date, { day: "numeric", month: "short", year: "2-digit" }), mark, implement, v.kind ? THROW_KIND_LABEL[v.kind] : null, v.order === null ? null : `intento ${v.order}`].filter(Boolean).join(" · ");
    return { id: v.id, label, implement, releaseS: v.releaseS, captureFps: v.captureFps };
  });
  return (
    <>
      <PageHeader title="Comparar vídeos" description="Dos lanzamientos a la vez, alineados en la suelta. La comparación no se guarda." />
      <ThrowVideoCompare options={options} initial={typeof a === "string" && options.some((o) => o.id === a) ? a : ""} />
    </>
  );
}
