import type { Metadata } from "next";
import { Inter } from "next/font/google";
import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { WorkspaceProvider } from "@/lib/workspace";
import "./globals.css";

const inter = Inter({
  subsets: ["latin"],
  variable: "--font-inter",
  display: "swap",
});

export const metadata: Metadata = {
  title: {
    default: "Pórtico",
    template: "%s · Pórtico",
  },
  description:
    "Concursos, contratos e alertas de contratação pública em Portugal.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="pt"
      className={`${inter.variable} h-full antialiased`}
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
