import type { LucideIcon } from "lucide-react";
import {
  Boxes,
  CalendarDays,
  Factory,
  FileText,
  Handshake,
  Landmark,
  PackageCheck,
  ReceiptText,
  Search,
  Send,
  Settings,
  ShipWheel,
  UsersRound,
  Workflow,
} from "lucide-react";

export type RomikuNavigationItem = {
  icon: LucideIcon;
  label: string;
  path: string;
  startsGroup?: boolean;
};

export const romikuNavigation: RomikuNavigationItem[] = [
  { icon: Workflow, label: "工作台", path: "/" },
  { icon: Search, label: "全局搜索", path: "/search" },
  {
    icon: Send,
    label: "外贸开发",
    path: "/outbound-development",
    startsGroup: true,
  },
  { icon: UsersRound, label: "正式客户", path: "/formal-customers" },
  { icon: FileText, label: "报价单", path: "/quotes", startsGroup: true },
  { icon: ReceiptText, label: "PI", path: "/pi" },
  { icon: Handshake, label: "订单", path: "/orders" },
  { icon: Landmark, label: "收款", path: "/receivables" },
  { icon: Factory, label: "生产", path: "/production" },
  {
    icon: ShipWheel,
    label: "装箱与发货",
    path: "/packing-shipping",
  },
  { icon: CalendarDays, label: "日历", path: "/calendar", startsGroup: true },
  { icon: PackageCheck, label: "供应商", path: "/suppliers" },
  { icon: Boxes, label: "产品库", path: "/product-library" },
  { icon: Settings, label: "设置", path: "/settings", startsGroup: true },
];
