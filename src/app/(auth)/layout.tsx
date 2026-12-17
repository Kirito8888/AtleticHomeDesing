import { Activity } from "lucide-react";
import { redirect } from "next/navigation";

import { AuthorshipFooter } from "@/components/legal/authorship-footer";
import { PurgePrivateCache } from "@/components/purge-private-cache";
import { currentSession } from "@/lib/auth/current";

export default async function AuthLayout({ children }: LayoutProps<"/">) {
  // Con sesión válida (comprobación completa: un token revocado no cuenta) no tiene sentido ver /login, /register ni /reset.
  // AT13b: antes lo hacía el proxy; allí, sin consultar la BD, un token revocado daría un bucle /login ↔ /.
  if ((await currentSession())?.user?.id) redirect("/");
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center px-4 py-10">
      <PurgePrivateCache />
      <div className="mb-6 flex items-center gap-2 text-2xl font-bold tracking-tight">
        <Activity className="size-7" /> Atlenza
      </div>
      <div className="w-full max-w-sm">{children}</div>
      <AuthorshipFooter className="max-w-sm" />
    </main>
  );
}
