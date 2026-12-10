import { type ReactNode, Suspense } from "react";
import { ErrorBoundary } from "react-error-boundary";
import { Link, useLocation } from "react-router";
import { DocumentRollbackBoundary } from "../commercial/documentRollback";
import {
  Sidebar,
  SidebarContent,
  SidebarHeader,
  SidebarProvider,
  SidebarTrigger,
} from "@/components/ui/sidebar";
import { Skeleton } from "@/components/ui/skeleton";
import { Error } from "@/components/admin/error";
import { RomikuPrimaryNavigation } from "./RomikuPrimaryNavigation";
import { QuickJump } from "./QuickJump";
import { romikuBrand } from "../branding/brand";

export const RomikuLayout = ({ children }: { children: ReactNode }) => {
  const { pathname } = useLocation();
  return (
    <SidebarProvider className="romiku-ds">
      <Sidebar variant="floating" collapsible="icon">
        <SidebarHeader>
          <Link
            to="/"
            aria-label={romikuBrand.title}
            className="px-3 py-2 text-base font-semibold text-sidebar-foreground no-underline"
          >
            <img
              alt=""
              className="mb-1 h-auto w-32 rounded-sm bg-white p-1 group-data-[collapsible=icon]:hidden"
              src={romikuBrand.darkModeLogo}
            />
            <span className="group-data-[collapsible=icon]:hidden">
              {romikuBrand.title}
            </span>
            <span className="hidden group-data-[collapsible=icon]:inline">
              R
            </span>
          </Link>
          <QuickJump />
        </SidebarHeader>
        <SidebarContent>
          <RomikuPrimaryNavigation />
        </SidebarContent>
      </Sidebar>
      <main
        className="min-h-svh min-w-0 flex-1 px-4 py-6 md:px-8"
        id="main-content"
      >
        <header className="mb-4 flex md:hidden">
          <SidebarTrigger aria-label="打开主导航" />
        </header>
        <ErrorBoundary FallbackComponent={Error}>
          <Suspense fallback={<Skeleton className="h-12 w-12 rounded-full" />}>
            <DocumentRollbackBoundary pathname={pathname}>
              {children}
            </DocumentRollbackBoundary>
          </Suspense>
        </ErrorBoundary>
      </main>
    </SidebarProvider>
  );
};
