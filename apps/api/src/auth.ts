/**
 * Fastify preHandler middleware enforcing strict role boundaries via the x-role header.
 * Keeps parent-only management routes isolated from child device endpoints (401 if missing, 403 if wrong role).
 */
import type { FastifyReply, FastifyRequest } from "fastify";

export type ApiRole = "parent" | "device";

export function requireRole(expected: ApiRole) {
  return async function roleGuard(
    request: FastifyRequest,
    reply: FastifyReply,
  ): Promise<void> {
    const rawRole = request.headers["x-role"];
    const role = Array.isArray(rawRole) ? rawRole[0] : rawRole;

    if (!role) {
      reply.code(401).send({
        error: "Unauthorized",
        message: "Missing required x-role header",
      });
      return;
    }

    if (role !== expected) {
      reply.code(403).send({
        error: "Forbidden",
        message: `Role '${role}' is not permitted on this endpoint (requires '${expected}')`,
      });
      return;
    }
  };
}
