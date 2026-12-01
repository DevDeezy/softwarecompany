import type { Metadata } from "next";
import { TenderList } from "@/components/tenders/tender-list";

export const metadata: Metadata = {
  title: "Concursos",
};

export default function TendersPage() {
  return <TenderList />;
}
