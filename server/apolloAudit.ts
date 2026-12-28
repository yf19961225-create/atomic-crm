import type { ApolloRow } from "../shared/apollo.js";
// Reviewed CSV candidates are injected into the authenticated server archive only.
export const audit: { date: string; rows: ApolloRow[] } = {
  date: "",
  rows: [],
};
