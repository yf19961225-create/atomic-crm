// Server memory only. The private archive is never shipped to unauthenticated clients.
export let wydPayload = "";
export function setArchive(payload: string) {
  wydPayload = payload;
}
