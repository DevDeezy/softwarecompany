export type AlvaraRequirement = {
  subcategoryId: string;
  classe: number | null;
};

export type Qualification = {
  subcategoryId: string;
  classe: number;
};

export type AlvaraFitStatus = "compativel" | "em-falta" | "sem-exigencia";

export type AlvaraFit = {
  status: AlvaraFitStatus;
  label: "Compatível" | "Alvará em falta" | "Sem exigência";
  detail: string;
};

const LABELS: Record<AlvaraFitStatus, AlvaraFit["label"]> = {
  compativel: "Compatível",
  "em-falta": "Alvará em falta",
  "sem-exigencia": "Sem exigência",
};

export function alvaraFit(requirements: AlvaraRequirement[], qualifications: Qualification[]): AlvaraFit {
  const needed = requirements.filter((item) => item.subcategoryId);
  if (needed.length === 0) {
    return { status: "sem-exigencia", label: LABELS["sem-exigencia"], detail: "O anúncio não indica exigência de alvará." };
  }
  const missing: string[] = [];
  for (const requirement of needed) {
    const held = qualifications.find((item) => item.subcategoryId === requirement.subcategoryId);
    const requiredClass = requirement.classe ?? 0;
    if (!held) {
      missing.push(`falta a subcategoria ${requirement.subcategoryId}${requiredClass ? ` classe ${requiredClass}` : ""}`);
      continue;
    }
    if (requiredClass > 0 && held.classe < requiredClass) {
      missing.push(`${requirement.subcategoryId} está na classe ${held.classe} e o concurso pede classe ${requiredClass}`);
    }
  }
  if (missing.length > 0) {
    return { status: "em-falta", label: LABELS["em-falta"], detail: missing.join("; ") };
  }
  return {
    status: "compativel",
    label: LABELS.compativel,
    detail: "O alvará da empresa cobre as subcategorias e classes pedidas.",
  };
}

export function compatibleOnlySql(companyParam: string) {
  return `(
    NOT EXISTS (
      SELECT 1 FROM tender_alvara_requirements ar
       WHERE ar.tender_id = t.id
    )
    OR NOT EXISTS (
      SELECT 1
        FROM tender_alvara_requirements ar
       WHERE ar.tender_id = t.id
         AND NOT EXISTS (
           SELECT 1
             FROM company_qualifications cq
            WHERE cq.company_id = ${companyParam}
              AND cq.subcategory_id = ar.subcategory_id
              AND cq.classe >= COALESCE(ar.classe, 0)
         )
    )
  )`;
}
