import { createContext } from "react";
import {
  lookupKey,
  type Contacts,
} from "../../../../../shared/contactEvidence";
import type { Profile } from "./archive";
import { requestArchive } from "./loadArchive";

export const LookupScope = createContext("");
export function contactOptions(
  scope: string,
  p: Profile,
  deep: boolean,
  consent: boolean,
  paused = false,
) {
  const key = lookupKey(p);
  return {
    queryKey: ["wyd-contact", scope, key, deep, consent],
    queryFn: async ({ signal }: { signal: AbortSignal }) => {
      const r = await requestArchive(
        key +
          (deep ? "&depth=deep" : "") +
          (deep && paused ? "&pauseWeb=1" : "") +
          (consent ? "&backup=1" : ""),
        signal,
      );
      const data: Contacts = await r.json();
      if (
        !Array.isArray(data.people) ||
        !Array.isArray(data.whatsapp) ||
        !Array.isArray(data.sites) ||
        (deep && !data.searchStatus)
      )
        throw Error("联系人结果格式异常");
      return data;
    },
    gcTime: scope ? 900000 : 0,
    staleTime: scope ? 900000 : 0,
    retry: false,
    refetchOnWindowFocus: false,
  };
}
