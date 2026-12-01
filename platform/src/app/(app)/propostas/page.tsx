import type { Metadata } from "next";
import { ProposalList } from "@/components/proposals/proposal-list";

export const metadata: Metadata = {
  title: "Propostas",
};

export default function ProposalsPage() {
  return <ProposalList />;
}
