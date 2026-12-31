import Link from "next/link";
import { notFound } from "next/navigation";

import { PageHeader } from "@/components/page-header";
import { SharedVideo } from "@/components/training/throw-video-shared";
import { ApiError } from "@/lib/api";
import { pageUser } from "@/lib/auth/page";
import { formatDate, TECHNICAL_EVENT_LABEL } from "@/lib/format";
import { sharedVideo } from "@/lib/training/throw-video-share-service";

export const metadata = { title: "Vídeo compartido · Atlenza" };

/** v3.28 · Un vídeo compartido conmigo. Si ya no lo está (o nunca lo estuvo), 404. */
export default async function SharedVideoPage({ params }: PageProps<"/coach/videos/[id]">) {
  const user = await pageUser();
  const { id } = await params;
  let v: Awaited<ReturnType<typeof sharedVideo>>;
  try {
    v = await sharedVideo(user, id);
  } catch (e) {
    if (e instanceof ApiError) notFound();
    throw e;
  }
  const about = [v.event ? (TECHNICAL_EVENT_LABEL[v.event] ?? v.event) : null, v.date ? formatDate(v.date) : null].filter(Boolean).join(" · ");
  return (
    <>
      <PageHeader title={`Vídeo de ${v.athlete}`} description={about || undefined} />
      <p className="mb-3 text-xs">
        <Link href="/coach/videos" className="inline-flex min-h-11 items-center underline underline-offset-2">
          ← Vídeos compartidos
        </Link>
      </p>
      <SharedVideo id={v.id} name={`Vídeo de ${v.athlete}`} initial={v.comments} />
    </>
  );
}
