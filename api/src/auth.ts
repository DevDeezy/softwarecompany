import { SignJWT, jwtVerify } from "jose";
import type { FastifyReply, FastifyRequest } from "fastify";
import { findUserById, type AuthUser } from "./db.js";

const encoder = new TextEncoder();

export async function signSession(user: AuthUser, secret: string, ttl: string) {
  return new SignJWT({
    role: user.role,
    companyId: user.companyId,
    plan: user.plan,
  })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(user.id)
    .setIssuedAt()
    .setExpirationTime(ttl)
    .sign(encoder.encode(secret));
}

export async function requireUser(request: FastifyRequest, reply: FastifyReply) {
  const header = request.headers.authorization;
  if (!header?.startsWith("Bearer ")) {
    return reply.code(401).send({ error: "unauthorized", message: "Token em falta." });
  }
  try {
    const { payload } = await jwtVerify(header.slice(7), encoder.encode(process.env.JWT_SECRET));
    const id = typeof payload.sub === "string" ? payload.sub : "";
    const user = id ? await findUserById(id) : null;
    if (!user) {
      return reply.code(401).send({ error: "unauthorized", message: "Sessão inválida." });
    }
    request.authUser = user;
  } catch {
    return reply.code(401).send({ error: "unauthorized", message: "Sessão inválida." });
  }
}

export function canReadProposals(user: AuthUser) {
  return user.plan !== "core";
}

export function canWriteProposals(user: AuthUser) {
  return canReadProposals(user) && (user.role === "admin" || user.role === "gestor");
}

declare module "fastify" {
  interface FastifyRequest {
    authUser?: AuthUser;
  }
}
