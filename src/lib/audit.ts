// Kept free of imports so it runs under the plain Node test runner (same wording as format.ts).
const ROLE_LABELS: Record<string, string> = { MEMBER: "Member", COUNSELLOR: "Mentor", ADMIN: "Admin", SUPER_ADMIN: "Super admin" };
const roleLabel = (role: string | null) => (role ? ROLE_LABELS[role] ?? humanize(role) : "");
const humanize = (value: string | null) => {
  const words = (value ?? "").replace(/_/g, " ").toLowerCase();
  return words.charAt(0).toUpperCase() + words.slice(1);
};

type AuditLike = { action: string; metadata?: Record<string, unknown> | null };
const text = (value: unknown) => (typeof value === "string" && value.trim() ? value.trim() : null);

/**
 * One readable line of detail for an audit-trail entry, from what the server recorded with it, so administrators
 * can see whose account was deleted, what a role or status changed from and to, or which item was affected.
 * Null when there is nothing useful to add.
 */
export function auditSummary(log: AuditLike): string | null {
  const meta = log.metadata ?? {};
  const lga = text(meta.lga);
  const where = lga ? ` · ${lga} LGA` : "";
  switch (log.action) {
    case "ACCOUNT_DELETED": {
      const who = [text(meta.name), text(meta.email) ? `(${text(meta.email)})` : null].filter(Boolean).join(" ") || "An account";
      return `${who}${text(meta.role) ? ` · ${roleLabel(text(meta.role))}` : ""}${where}`;
    }
    case "USER_ROLE_CHANGED":
      return text(meta.from) && text(meta.to) ? `${roleLabel(text(meta.from))} → ${roleLabel(text(meta.to))}${where}` : null;
    case "USER_STATUS_CHANGED":
      return text(meta.from) && text(meta.to) ? `${humanize(text(meta.from))} → ${humanize(text(meta.to))}` : null;
    default:
      return text(meta.title) ?? text(meta.name) ?? null;
  }
}
