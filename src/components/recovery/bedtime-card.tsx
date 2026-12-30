import { BedtimeForm } from "@/components/recovery/bedtime-form";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import type { bedtimeTonight } from "@/lib/recovery/bedtime-service";
import { bedtimeWhy } from "@/lib/recovery/bedtime-why";
import type { BedtimeConfig } from "@/lib/recovery/bedtime";

export function BedtimeCard({ tonight, config }: { tonight: Awaited<ReturnType<typeof bedtimeTonight>>; config: BedtimeConfig }) {
  return (
    <Card id="acostarme" className="scroll-mt-20 gap-3 py-4" data-testid="bedtime-card">
      <CardHeader className="px-4">
        <CardTitle className="text-sm">Esta noche</CardTitle>
      </CardHeader>
      <CardContent className="grid gap-2 px-4 text-sm">
        {tonight ? (
          <>
            <p>
              Acuéstate hacia las <span className="text-2xl font-semibold tabular-nums">{tonight.bedtime}</span>
            </p>
            <p className="text-xs text-muted-foreground">{bedtimeWhy(tonight)}</p>
          </>
        ) : (
          <p className="text-muted-foreground">Di a qué hora sueles levantarte y te propongo a qué hora acostarte.</p>
        )}
        <details open={!tonight}>
          <summary className="flex min-h-11 cursor-pointer items-center underline underline-offset-4">Ajustar mi hora de levantarme</summary>
          <BedtimeForm initial={config} />
        </details>
      </CardContent>
    </Card>
  );
}
