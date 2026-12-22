import { Link } from "react-router";
import { CreateButton } from "@/components/admin/create-button";
import { DataTable } from "@/components/admin/data-table";
import { EditButton } from "@/components/admin/edit-button";
import { List } from "@/components/admin/list";
import { SearchInput } from "@/components/admin/search-input";
import { Button } from "@/components/ui/button";
import { supplierStatusLabel } from "../commercialLabels";
import { SupplierDeleteButton } from "./SupplierDeleteButton";

const SupplierActions = () => (
  <div className="ds-supplier-actions flex gap-2">
    <Button asChild variant="outline">
      <Link to="/supplier-contacts">联系人</Link>
    </Button>
    <CreateButton label="新建供应商" />
  </div>
);

export const SupplierList = () => (
  <List
    resource="romiku_suppliers"
    title="供应商"
    sort={{ field: "name", order: "ASC" }}
    filters={[<SearchInput source="q" alwaysOn key="supplier-search" />]}
    actions={<SupplierActions />}
  >
    <DataTable className="ds-supplier-table" bulkActionButtons={false}>
      <DataTable.Col source="name" label="供应商名称" />
      <DataTable.Col source="region" label="地区" />
      <DataTable.Col source="grade" label="等级" />
      <DataTable.Col
        source="status"
        label="状态"
        render={(record) => supplierStatusLabel(record.status)}
      />
      <DataTable.Col source="default_lead_days" label="默认交期（天）" />
      <DataTable.Col label="" className="ds-supplier-row-tools">
        <div className="ds-row-actions flex items-center gap-1">
          <EditButton label="编辑供应商" />
          <SupplierDeleteButton />
        </div>
      </DataTable.Col>
    </DataTable>
  </List>
);

export const SupplierContactList = () => (
  <List
    resource="romiku_supplier_contacts"
    title="供应商联系人"
    sort={{ field: "name", order: "ASC" }}
  >
    <DataTable className="ds-supplier-table" bulkActionButtons={false}>
      <DataTable.Col source="name" label="姓名" />
      <DataTable.Col source="title" label="职位" />
      <DataTable.Col source="department" label="部门" />
      <DataTable.Col source="email" label="邮箱" />
      <DataTable.Col source="phone" label="电话" />
      <DataTable.Col source="is_primary" label="主要联系人" />
      <DataTable.Col label="" className="ds-supplier-row-tools">
        <EditButton label="编辑联系人" />
      </DataTable.Col>
    </DataTable>
  </List>
);
