import { CRM } from "@/components/atomic-crm/root/CRM";
import { RomikuLayout } from "@/components/romiku/layout/RomikuLayout";
import { romikuRoutes } from "@/components/romiku/routes/RomikuRoutes";
import { RomikuWorkbench } from "@/components/romiku/workbench/RomikuWorkbench";
import { romikuResources } from "@/components/romiku/resources";
import { romikuBrand } from "@/components/romiku/branding/brand";
import { romikuI18nProvider } from "@/components/romiku/branding/i18nProvider";
import { applyRomikuBrand } from "@/components/romiku/branding/configuration";
import { localStorageStore, type Store } from "ra-core";
import { lazy, useEffect, type ReactNode } from "react";
import { useIsMobile } from "@/hooks/use-mobile";
import { useLocation } from "react-router";
import { installNumericInputWheelGuard } from "./components/romiku/shared/numericInputGuard";

const PhoneFrame = lazy(() => import("./components/romiku/mobile/PhoneFrame"));
function AdaptiveLayout({ children }: { children: ReactNode }) {
  const mobile = useIsMobile();
  const { pathname, search } = useLocation();
  const phone =
    mobile || (pathname === "/" && new URLSearchParams(search).has("phone"));
  return (
    <RomikuLayout>
      {phone ? <PhoneFrame>{children}</PhoneFrame> : children}
    </RomikuLayout>
  );
}

const baseStore = localStorageStore(undefined, "CRM");
const romikuStore: Store = {
  ...baseStore,
  getItem: (key, defaultValue) =>
    key === "app.configuration"
      ? (applyRomikuBrand(
          baseStore.getItem(key, defaultValue) ?? {},
        ) as typeof defaultValue)
      : baseStore.getItem(key, defaultValue),
  setItem: (key, value) =>
    baseStore.setItem(
      key,
      key === "app.configuration" ? applyRomikuBrand(value ?? {}) : value,
    ),
  subscribe: (key, callback) =>
    baseStore.subscribe(key, (value) =>
      callback(
        key === "app.configuration" ? applyRomikuBrand(value ?? {}) : value,
      ),
    ),
};

/**
 * Application entry point
 *
 * Customize Atomic CRM by passing props to the CRM component:
 *  - companySectors
 *  - darkTheme
 *  - dealCategories
 *  - dealPipelineStatuses
 *  - dealStages
 *  - lightTheme
 *  - darkModeLogo / lightModeLogo
 *  - noteStatuses
 *  - taskTypes
 *  - title
 * ... as well as all the props accepted by shadcn-admin-kit's <Admin> component.
 *
 * Logos must be an imported asset, an absolute URL, or a data URI — never a
 * route-relative path like "./img/logo.png", which breaks on nested routes.
 *
 * @example
 * import logoDark from "./logo-dark.svg";
 * import logoLight from "./logo-light.svg";
 *
 * const App = () => (
 *    <CRM
 *       darkModeLogo={logoDark}
 *       lightModeLogo={logoLight}
 *       title="Acme CRM"
 *    />
 * );
 */
const App = () => {
  useEffect(() => installNumericInputWheelGuard(document), []);
  return (
    <CRM
      additionalRoutes={romikuRoutes}
      additionalResources={romikuResources}
      dashboard={RomikuWorkbench}
      darkModeLogo={romikuBrand.darkModeLogo}
      i18nProvider={romikuI18nProvider}
      layout={AdaptiveLayout}
      lightModeLogo={romikuBrand.lightModeLogo}
      store={romikuStore}
      title={romikuBrand.title}
    />
  );
};

export default App;
