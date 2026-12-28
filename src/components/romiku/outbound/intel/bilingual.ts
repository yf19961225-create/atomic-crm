import { canon } from "../../../../../shared/publicResearch";
const vocabulary: [RegExp, string][] = [
  [/\b(remov\w*|quita ?esmalte\w*|removedor\w*)\b/, "卸甲产品"],
  [/\b(builder|constructor\w*)\b/, "建构胶"],
  [/\b(top ?coat|finish gel|sellador\w*)\b/, "封层"],
  [/\b(base coat|rubber base|base gel|gel base|base para unas)\b/, "底胶"],
  [/\b(polvo\w*|powder)\b/, "美甲粉"],
  [/\b(aceite\w*|cuticle oil)\b/, "护理油"],
  [/\b(mon[oó]mero\w*|monomer)\b/, "美甲单体液"],
  [
    /\b(semipermanente\w*|gel ?polish|color gel|gel color|esmalte\w* (?:en )?gel|gel (?:para|de) unas|esmalte\w*.*forma cosmetica *:? *gel)\b/,
    "甲油胶",
  ],
  [/\b(esmalte\w*|nail polish|nail lacquer|barniz)\b/, "指甲油"],
  [/\b(nail lamp|lampara\w*)\b/, "灯具"],
  [/\b(torno|nail drill)\b/, "打磨机"],
  [/\b(exfoliante\w*)\b/, "去角质产品"],
  [/\bcrema\w*\b/, "护理霜"],
  [/\bgel\b/, "凝胶类产品"],
  [/\b(unas|nails?|manicure|pedicure|manicura)\b/, "美甲护理用品"],
];
export function zhSummary(original: string) {
  const s = canon(original);
  const kind = vocabulary.find(([re]) => re.test(s))?.[1];
  if (!kind) return "";
  const parts = [kind];
  const sizes = [
    ...new Set(
      Array.from(
        s.matchAll(/\b(\d+(?:[,.]\d+)?)\s*(ml|gr?|kg|oz)\b/g),
        (m) =>
          m[1].replace(",", ".") +
          " " +
          (m[2] === "ml"
            ? "毫升"
            : m[2] === "kg"
              ? "千克"
              : m[2] === "oz"
                ? "盎司"
                : "克"),
      ),
    ),
  ];
  if (sizes.length) parts.push(sizes.slice(0, 5).join(" / "));
  const pay = s.match(
    /payments? terms?\s*:?\s*(\d+) days before the ship arrived/,
  );
  if (pay) parts.push("付款条款原文为船到港前 " + pay[1] + " 天");
  return parts.join(" · ");
}
