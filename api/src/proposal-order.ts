import type { PoolClient } from "pg";

export const PROPOSAL_STATUSES = ["rascunho", "em-revisao", "submetida", "ganha", "perdida"] as const;
export type ProposalStatus = (typeof PROPOSAL_STATUSES)[number];

export function clampPosition(position: number, length: number) {
  if (!Number.isInteger(position) || position < 0 || length < 0) return null;
  return Math.min(position, length);
}

async function stageIds(client: PoolClient, companyId: string, status: string, excludeId: string) {
  const result = await client.query<{ id: string }>(
    `SELECT id
       FROM proposals
      WHERE company_id = $1 AND status = $2 AND id <> $3
      ORDER BY position ASC, updated_at DESC, id ASC`,
    [companyId, status, excludeId],
  );
  return result.rows.map((row) => row.id);
}

async function writeStageOrder(client: PoolClient, ids: string[]) {
  for (let index = 0; index < ids.length; index += 1) {
    await client.query(`UPDATE proposals SET position = $2 WHERE id = $1 AND position IS DISTINCT FROM $2`, [
      ids[index],
      index,
    ]);
  }
}

export async function reindexStage(client: PoolClient, companyId: string, status: string) {
  const result = await client.query<{ id: string }>(
    `SELECT id
       FROM proposals
      WHERE company_id = $1 AND status = $2
      ORDER BY position ASC, updated_at DESC, id ASC`,
    [companyId, status],
  );
  await writeStageOrder(
    client,
    result.rows.map((row) => row.id),
  );
}

export async function placeProposal(
  client: PoolClient,
  companyId: string,
  id: string,
  next: { status?: string; position?: number },
) {
  const current = await client.query<{ status: string; position: number }>(
    `SELECT status, position FROM proposals WHERE id = $1 AND company_id = $2 FOR UPDATE`,
    [id, companyId],
  );
  const row = current.rows[0];
  if (!row) return false;

  const fromStatus = row.status;
  const toStatus = next.status ?? fromStatus;
  await client.query(`SELECT id FROM proposals WHERE company_id = $1 AND status IN ($2, $3) FOR UPDATE`, [
    companyId,
    fromStatus,
    toStatus,
  ]);

  const destination = await stageIds(client, companyId, toStatus, id);
  const requested = next.position ?? (toStatus === fromStatus ? row.position : 0);
  const target = clampPosition(requested, destination.length);
  if (target === null) return false;

  destination.splice(target, 0, id);
  if (toStatus !== fromStatus) {
    await client.query(`UPDATE proposals SET status = $2 WHERE id = $1 AND company_id = $3`, [id, toStatus, companyId]);
    await writeStageOrder(client, await stageIds(client, companyId, fromStatus, id));
  }
  await writeStageOrder(client, destination);
  return true;
}
