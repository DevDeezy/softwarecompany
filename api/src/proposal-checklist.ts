export type ChecklistItem = {
  id: string;
  label: string;
  done: boolean;
  custom: boolean;
};

export const DEFAULT_CHECKLIST: ChecklistItem[] = [
  { id: "anexo-i", label: "Declaração Anexo I", done: false, custom: false },
  { id: "mapa", label: "Mapa de quantidades / preços", done: false, custom: false },
  { id: "certidoes", label: "Certidões válidas (Finanças e Seg. Social)", done: false, custom: false },
  { id: "alvara", label: "Verificação do alvará", done: false, custom: false },
  { id: "revisao", label: "Revisão final do preço e prazo", done: false, custom: false },
];

export function normalizeChecklist(value: unknown): ChecklistItem[] {
  if (!Array.isArray(value) || value.length === 0) return DEFAULT_CHECKLIST.map((item) => ({ ...item }));
  const items: ChecklistItem[] = [];
  for (const raw of value) {
    if (!raw || typeof raw !== "object") continue;
    const row = raw as Record<string, unknown>;
    const label = typeof row.label === "string" ? row.label.trim() : "";
    const id = typeof row.id === "string" ? row.id.trim() : "";
    if (!label || !id) continue;
    items.push({
      id: id.slice(0, 80),
      label: label.slice(0, 200),
      done: row.done === true,
      custom: row.custom === true,
    });
  }
  return items.length > 0 ? items : DEFAULT_CHECKLIST.map((item) => ({ ...item }));
}

export function checklistProgress(items: ChecklistItem[]) {
  const done = items.filter((item) => item.done).length;
  return { done, total: items.length, label: `${done}/${items.length} concluídos` };
}
