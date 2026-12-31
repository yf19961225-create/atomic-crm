import { expect, it } from "vitest";
import { documentTitle, documentXlsxFilename } from "./documentIdentity";
it("names including T and multilingual characters stay intact, blanks fall back", () => {
  expect(
    documentTitle({
      document_name: "October Tú 美甲灯",
      document_number: "OD001",
    }),
  ).toBe("October Tú 美甲灯");
  for (const document_name of [null, undefined, "", "   "])
    expect(
      documentTitle({ document_name, document_number: "OLD-CUSTOM-NUMBER" }),
    ).toBe("OLD-CUSTOM-NUMBER");
});

it("keeps punctuation, languages and spacing in the saved download name", () => {
  const name = "ROMIKU NAILS DEPORTIVO.BQTO QUOTE 2026.12.31";
  expect(
    documentXlsxFilename(
      { document_name: name, document_number: "RFQ001" },
      "QUOTE",
    ),
  ).toBe(name + ".xlsx");
  expect(
    documentXlsxFilename({ document_name: " 美甲灯  Tú.XLSX " }, "PI"),
  ).toBe("美甲灯  Tú.xlsx");
  expect(
    documentXlsxFilename({ document_name: "灯/磨机:白色?" }, "ORDER"),
  ).toBe("灯-磨机-白色-.xlsx");
});

it("falls back to the number, then the document type for unnamed files", () => {
  for (const document_name of [null, undefined, "", "   ", ".xlsx", "..."])
    expect(
      documentXlsxFilename(
        { document_name, document_number: "RFQ-1" },
        "QUOTE",
      ),
    ).toBe("RFQ-1.xlsx");
  expect(documentXlsxFilename({}, "PI")).toBe("PI.xlsx");
});
