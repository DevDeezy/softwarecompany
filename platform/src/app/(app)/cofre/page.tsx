import type { Metadata } from "next";
import { VaultView } from "@/components/vault/vault-view";

export const metadata: Metadata = {
  title: "Cofre",
};

export default function VaultPage() {
  return <VaultView />;
}
