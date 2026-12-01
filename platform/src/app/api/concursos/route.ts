import { REFERENCE_DATE } from "@/mock/taxonomy";
import { tenders } from "@/mock/tenders";

export const dynamic = "force-static";

export function GET() {
  return Response.json({
    fase: 1,
    fonte: "mock",
    referencia: REFERENCE_DATE,
    total: tenders.length,
    concursos: tenders,
  });
}
