import { useLayoutEffect } from "react";
import { useLocation } from "react-router";

// Only the last departure per list is needed. Keep scroll offsets in memory,
// without retaining business records or overriding unrelated navigation.
const positions = new Map<string, { key: string; y: number; x: number }>();

export function useDocumentListPosition(ready: boolean) {
  const { key, pathname, search, state } = useLocation();
  const returnKey = state?.restoreListKey ?? key;
  useLayoutEffect(() => {
    if (!ready) return;
    const offset = positions.get(pathname);
    if (!offset || offset.key !== returnKey) return;
    positions.delete(pathname);
    const table = document.querySelector<HTMLElement>(
      "#main-content .ds-data-table",
    );
    if (table) table.scrollLeft = offset.x;
    window.scrollTo({ top: offset.y, behavior: "instant" });
  }, [pathname, returnKey, ready]);
  return {
    state: { documentList: { key, pathname, search } },
    onClick: (event: React.MouseEvent) => {
      if (
        event.button !== 0 ||
        event.metaKey ||
        event.ctrlKey ||
        event.shiftKey ||
        event.altKey
      )
        return;
      positions.set(pathname, {
        key,
        y: window.scrollY,
        x: event.currentTarget.closest(".ds-data-table")?.scrollLeft ?? 0,
      });
    },
  };
}

export function useDocumentBackLink(pathname: string) {
  const origin = useLocation().state?.documentList;
  return origin?.pathname === pathname
    ? {
        to: { pathname, search: origin.search },
        state: { restoreListKey: origin.key },
      }
    : { to: pathname };
}
