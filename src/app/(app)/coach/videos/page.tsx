import Link from "next/link";

import { PageHeader } from "@/components/page-header";
import { pageUser } from "@/lib/auth/page";
import { formatDate, formatNum, TECHNICAL_EVENT_LABEL } from "@/lib/format";
import { sharedVideos } from "@/lib/training/throw-video-share-service";

export const metadata = { title: "Vídeos compartidos · Atlenza" };

/** v3.28 · Los vídeos que mis atletas han elegido compartir conmigo, uno a uno. */
export default async function SharedVideosPage() {
  const user = await pageUser();
  const videos = await sharedVideos(user);
  return (
    <>
      <PageHeader title="Vídeos compartidos" description="Los que tus atletas han elegido enseñarte. Pueden dejar de compartirlos cuando quieran." />
      <p className="mb-3 text-xs">
        <Link href="/coach" className="inline-flex min-h-11 items-center underline underline-offset-2">
          ← Mis atletas
        </Link>
      </p>
      {videos.length ? (
        <ul className="grid gap-2" aria-label="Vídeos compartidos">
          {videos.map((v) => (
            <li key={v.id}>
              <Link href={`/coach/videos/${v.id}`} prefetch={false} className="grid min-h-14 content-center rounded-md border px-3 py-2 text-sm hover:bg-accent">
                <span className="font-medium">{v.athlete}</span>
                <span className="text-xs text-muted-foreground">
                  {[v.event ? (TECHNICAL_EVENT_LABEL[v.event] ?? v.event) : null, formatDate(v.date ?? v.sharedAt), `${formatNum(v.durationMs / 1000, 1)} s`, v.comments ? `${v.comments} ${v.comments === 1 ? "comentario" : "comentarios"}` : "sin comentar"].filter(Boolean).join(" · ")}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-muted-foreground">Nadie te ha compartido un vídeo. Tu atleta lo hace desde el intento de su sesión, con «Compartir».</p>
      )}
    </>
  );
}
