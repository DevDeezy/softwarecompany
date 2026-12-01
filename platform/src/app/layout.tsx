import type { Metadata } from "next";
import { Outfit, Source_Serif_4 } from "next/font/google";
import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { WorkspaceProvider } from "@/lib/workspace";
import "./globals.css";

const outfit = Outfit({
  subsets: ["latin"],
  variable: "--font-outfit",
  display: "swap",
});

const sourceSerif = Source_Serif_4({
  subsets: ["latin"],
  variable: "--font-source-serif",
  display: "swap",
});

export const metadata: Metadata = {
  title: {
    default: "Pórtico",
    template: "%s · Pórtico",
  },
  description:
    "Demonstração da plataforma de concursos públicos para empresas de construção em Portugal. Fase 1, com dados simulados.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="pt"
      className={`${outfit.variable} ${sourceSerif.variable} h-full antialiased`}
    >
      <body className="min-h-full bg-background font-sans text-foreground">
        <TooltipProvider>
          <WorkspaceProvider>
            {children}
            <Toaster position="top-right" />
          </WorkspaceProvider>
        </TooltipProvider>
      </body>
    </html>
  );
}
