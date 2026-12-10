import { packingQuantity } from "./packingWorkflow";

type Row = Record<string, unknown>;
const number = (value: unknown) => Number(value || 0);

export type PackingTotals = {
  quantity: number;
  cartons: number;
  cbm: number;
  weight: number;
  missingSize: number;
};

/** Sums of a packing list's rows; `missingSize` counts rows without L×W×H. */
export function packingTotals(items: Row[]): PackingTotals {
  return items.reduce<PackingTotals>(
    (sum, item) => {
      const volume =
        number(item.length_cm) * number(item.width_cm) * number(item.height_cm);
      return {
        quantity: sum.quantity + packingQuantity(item),
        cartons: sum.cartons + number(item.cartons),
        cbm: sum.cbm + (volume * number(item.cartons)) / 1_000_000,
        weight:
          sum.weight + number(item.carton_weight_kg) * number(item.cartons),
        missingSize: sum.missingSize + (volume > 0 ? 0 : 1),
      };
    },
    { quantity: 0, cartons: 0, cbm: 0, weight: 0, missingSize: 0 },
  );
}

/** Usable volume per container type, in CBM (common loading practice). */
export const CONTAINERS = [
  { name: "20GP", cbm: 28 },
  { name: "40GP", cbm: 58 },
  { name: "40HQ", cbm: 68 },
] as const;

/** Smallest single container that holds the volume, with the room left. */
export function containerFit(cbm: number) {
  if (cbm <= 0) return null;
  const fit = CONTAINERS.find((container) => cbm <= container.cbm);
  if (!fit) return { name: "多柜", used: 1, left: 0 };
  return { name: fit.name, used: cbm / fit.cbm, left: fit.cbm - cbm };
}
