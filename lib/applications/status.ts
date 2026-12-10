import type { ApplicationStatus } from "@prisma/client";

/**
 * The ONLY status text vendors may see. Several internal statuses map to one
 * label on purpose, so vendors never learn the result of AI checks.
 */
export function vendorStatusLabel(status: ApplicationStatus): string {
  switch (status) {
    case "SUBMITTED": return "Submitted";
    case "AI_CHECKING":
    case "MANUAL_REVIEW": return "In review";
    case "ON_HOLD": return "On hold";
    case "APPROVED": return "Approved";
    case "LIVE": return "Live";
  }
}
