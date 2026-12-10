import { expect, it, vi } from "vitest";
import { render } from "vitest-browser-react";
import { DataProviderContext, type DataProvider } from "ra-core";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router";
import {
  useDocumentPrefetch,
  useParallelDocumentSnapshot,
} from "./documentPrefetch";

const providerWith = (calls: string[]) =>
  ({
    getOne: vi.fn(async (resource: string, { id }: { id: string }) => {
      calls.push(`getOne:${resource}:${id}`);
      return { data: { id } };
    }),
    documentSnapshot: vi.fn(async ({ documentId }: { documentId: string }) => {
      calls.push(`snapshot:${documentId}`);
      return { header: { id: documentId }, items: [] };
    }),
  }) as unknown as DataProvider;

const wrap = (provider: DataProvider, node: React.ReactNode) => (
  <MemoryRouter>
    <QueryClientProvider client={new QueryClient()}>
      <DataProviderContext.Provider value={provider}>
        {node}
      </DataProviderContext.Provider>
    </QueryClientProvider>
  </MemoryRouter>
);

it("starts loading a document's line items as soon as its page opens", async () => {
  // Arrange
  const calls: string[] = [];
  function Detail() {
    useParallelDocumentSnapshot("quote", "q1");
    return null;
  }

  // Act
  await render(wrap(providerWith(calls), <Detail />));

  // Assert
  await expect.poll(() => calls).toEqual(["snapshot:q1"]);
});

it("loads a document's header and items while the pointer rests on its link", async () => {
  // Arrange
  const calls: string[] = [];
  function Row() {
    const prefetch = useDocumentPrefetch("order", "romiku_orders");
    return (
      <a href="#" onPointerEnter={() => prefetch("o1")}>
        订单 o1
      </a>
    );
  }
  const screen = await render(wrap(providerWith(calls), <Row />));

  // Act
  await screen.getByText("订单 o1").hover();

  // Assert
  await expect
    .poll(() => [...calls].sort())
    .toEqual(["getOne:romiku_orders:o1", "snapshot:o1"]);
});
