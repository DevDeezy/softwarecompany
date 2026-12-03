export const dynamic = "force-static";

export function GET() {
  return Response.json({
    fonte: "api",
    total: 0,
    concursos: [],
  });
}
