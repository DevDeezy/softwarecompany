import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export default function NotFound() {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-3 px-6 text-center">
      <p className="text-xs font-medium tracking-[0.16em] text-copper uppercase">
        Pórtico
      </p>
      <h1 className="font-heading text-3xl">Esta página não está na demonstração</h1>
      <p className="max-w-md text-sm text-muted-foreground">
        O endereço não corresponde a um concurso, a uma proposta ou ao dossiê
        de exemplo.
      </p>
      <Link href="/" className={cn(buttonVariants(), "mt-2 h-10")}>
        Ir para a entrada
      </Link>
    </div>
  );
}
