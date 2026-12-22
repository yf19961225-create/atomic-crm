import { expect, it } from "vitest";
import { render } from "vitest-browser-react";
import { userEvent } from "vitest/browser";
import { MemoryRouter, Route, Routes, useLocation } from "react-router";
import { QuickJump } from "./QuickJump";
import "@/index.css";

function Where() {
  const location = useLocation();
  return <p data-testid="where">{location.pathname + location.search}</p>;
}

async function setup() {
  return render(
    <MemoryRouter initialEntries={["/"]}>
      <QuickJump />
      <Routes>
        <Route path="*" element={<Where />} />
      </Routes>
    </MemoryRouter>,
  );
}

it("opens with the keyboard shortcut and jumps to a page by name", async () => {
  const screen = await setup();
  await userEvent.keyboard("{Control>}k{/Control}");
  await expect
    .element(screen.getByRole("option", { name: "网站询盘", exact: true }))
    .not.toBeInTheDocument();
  await screen.getByPlaceholder(/搜单号/).fill("收款");
  await screen.getByRole("option", { name: "收款", exact: true }).click();
  await expect
    .element(screen.getByTestId("where"))
    .toHaveTextContent("/receivables");
});

it("searches every record for the typed text", async () => {
  const screen = await setup();
  await screen.getByRole("button", { name: /快速跳转/ }).click();
  await screen.getByPlaceholder(/搜单号/).fill("andes");
  await screen.getByRole("option", { name: /在全部记录里搜索/ }).click();
  await expect
    .element(screen.getByTestId("where"))
    .toHaveTextContent("/search?q=andes");
});
