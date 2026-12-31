/**
 * Accept only the frozen XLSX bytes produced by `renderOrderXlsx`.
 * No PDF renderer may re-read Order, Product Library, Sanity, or Customer data.
 */
export type OrderXlsxToPdfConverter = (
  finalXlsx: ArrayBuffer,
) => Promise<ArrayBuffer>;
