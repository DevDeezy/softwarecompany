import { REFERENCE_DATE } from "@/mock/taxonomy";
import { tenders } from "@/mock/tenders";

export function GET() {
  return Response.json({
    fase: 1,
    fonte: "mock",
    referencia: REFERENCE_DATE,
    total: tenders.length,
    concursos: tenders,
  });
}
