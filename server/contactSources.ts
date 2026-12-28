// Dated reviews are served to verified administrators, never bundled with the UI.
import type { Lead } from "../shared/contactEvidence.js";
export const reviews: Record<string, Lead> = {};
// Independently checked public identity pages. Reference records remain on the server.
export type BusinessSource = { proof: string; marker: string; pages: string[] };
export const businessSources: Record<string, BusinessSource> = {};
