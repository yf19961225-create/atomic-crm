import { RomikuDatePicker } from "../shared/RomikuDatePicker";
import { useAppDraft } from "../updates/drafts";
import { useCallback, useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  addCostHistory,
  saveInternalNotes,
  savePackingDefaults,
  saveSupplier,
  type DrawerCost,
  type DrawerExtension,
  type DrawerSupplier,
  type PackingDefaults,
  type ProductDrawerClient,
  type ProductDrawerReadClient,
  type SupplierOption,
} from "./productDrawerActions";
import { ProductDrawerFacts, costSourceLabel } from "./ProductDrawerFacts";
import type { SanityCatalogProduct } from "./sanityCatalogSource";
import { ProductCandidateImage } from "./ProductCandidateImage";
import { createSupabaseProductDrawerClient } from "./supabaseProductDrawerClient";
import {
  createProductSupplierManagementClient,
  type ProductSupplierManagementClient,
  ProductSupplierActionError,
} from "./productSupplierManagementClient";

type DrawerClient = ProductDrawerClient & ProductDrawerReadClient;
type Props = {
  product: SanityCatalogProduct | null;
  resolvedImageUrl?: string;
  imageCandidates?: string[];
  websiteImageUrl?: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  refreshOverlay: (product: SanityCatalogProduct) => Promise<void>;
  client?: DrawerClient;
  managementClient?: ProductSupplierManagementClient;
};

const defaultClient = createSupabaseProductDrawerClient();
const defaultManagementClient = createProductSupplierManagementClient();

const productText = (value?: Record<string, string>) =>
  value?.zh ?? value?.en ?? value?.es ?? "—";
const fieldValue = (value: unknown) =>
  typeof value === "string" || typeof value === "number"
    ? String(value)
    : value == null
      ? "—"
      : productText(value as Record<string, string>);

const emptySupplierForm = () => ({
  supplier_id: "",
  supplier_item_number: "",
  moq: "",
  lead_days: "",
  preferred: false,
});
const emptyPackingForm = () => ({
  qty_per_carton: "",
  length_cm: "",
  width_cm: "",
  height_cm: "",
  carton_weight_kg: "",
});
const packingFormFrom = (extension: DrawerExtension | null) => ({
  qty_per_carton:
    extension?.qty_per_carton == null ? "" : String(extension.qty_per_carton),
  length_cm: extension?.length_cm == null ? "" : String(extension.length_cm),
  width_cm: extension?.width_cm == null ? "" : String(extension.width_cm),
  height_cm: extension?.height_cm == null ? "" : String(extension.height_cm),
  carton_weight_kg:
    extension?.carton_weight_kg == null
      ? ""
      : String(extension.carton_weight_kg),
});
const numericSnapshot = (form: Record<string, string>) =>
  JSON.stringify(
    Object.values(form).map((value) =>
      value.trim() === "" ? null : Number(value),
    ),
  );
const packingValues = (
  form: ReturnType<typeof emptyPackingForm>,
): PackingDefaults => ({
  qty_per_carton:
    form.qty_per_carton.trim() === "" ? null : Number(form.qty_per_carton),
  length_cm: form.length_cm.trim() === "" ? null : Number(form.length_cm),
  width_cm: form.width_cm.trim() === "" ? null : Number(form.width_cm),
  height_cm: form.height_cm.trim() === "" ? null : Number(form.height_cm),
  carton_weight_kg:
    form.carton_weight_kg.trim() === "" ? null : Number(form.carton_weight_kg),
});

const supplierFormFrom = (supplier: DrawerSupplier | null, supplierId = "") =>
  supplier
    ? {
        supplier_id: supplier.supplier_id,
        supplier_item_number: supplier.supplier_item_number ?? "",
        moq: supplier.moq == null ? "" : String(supplier.moq),
        lead_days: supplier.lead_days == null ? "" : String(supplier.lead_days),
        preferred: Boolean(supplier.preferred),
      }
    : { ...emptySupplierForm(), supplier_id: supplierId };

const supplierSnapshot = (form: ReturnType<typeof emptySupplierForm>) =>
  JSON.stringify(
    Object.entries(form).map(([key, value]) => [
      key,
      typeof value === "string" &&
      !["supplier_id", "supplier_item_number"].includes(key)
        ? Number(value) || null
        : value,
    ]),
  );
const hasInvalidNumericInput = (form: HTMLFormElement) =>
  Array.from(form.elements).some(
    (field) => field instanceof HTMLInputElement && field.validity.badInput,
  );
const costSourceValue = (value: FormDataEntryValue | null) => {
  const source = String(value ?? "manual");
  return source === "手动" ? "manual" : source;
};
const costSnapshot = (form: HTMLFormElement, dateOverride?: string) => {
  const values = new FormData(form);
  const cost = String(values.get("cost") ?? "");
  return JSON.stringify([
    cost.trim() === "" ? null : Number(cost),
    String(values.get("currency") ?? "")
      .trim()
      .toUpperCase(),
    dateOverride ?? String(values.get("effective_date") ?? ""),
    costSourceValue(values.get("source_type")),
    hasInvalidNumericInput(form),
  ]);
};
const emptyCostSnapshot = JSON.stringify([null, "USD", "", "manual", false]);

// A closed drawer owns no editor session, even when its parent stays mounted.
export const SanityProductDrawer = (props: Props) =>
  props.open && props.product ? (
    <ProductDrawerSession key={props.product.id} {...props} />
  ) : null;

const ProductDrawerSession = ({
  product,
  resolvedImageUrl,
  imageCandidates,
  websiteImageUrl,
  open,
  onOpenChange,
  refreshOverlay,
  client = defaultClient,
  managementClient = defaultManagementClient,
}: Props) => {
  const [extension, setExtension] = useState<DrawerExtension | null>(null);
  const [suppliers, setSuppliers] = useState<DrawerSupplier[]>([]);
  const [costs, setCosts] = useState<DrawerCost[]>([]);
  const [supplierOptions, setSupplierOptions] = useState<SupplierOption[]>([]);
  const [notes, setNotes] = useState("");
  const [selectedSupplier, setSelectedSupplier] =
    useState<DrawerSupplier | null>(null);
  const [editingSupplier, setEditingSupplier] = useState<DrawerSupplier | null>(
    null,
  );
  const [editForm, setEditForm] = useState(emptySupplierForm);
  const [editBaseline, setEditBaseline] = useState(emptySupplierForm);
  const [replacingSupplier, setReplacingSupplier] =
    useState<DrawerSupplier | null>(null);
  const [replacementSupplierId, setReplacementSupplierId] = useState("");
  const [replacementPreferred, setReplacementPreferred] = useState(false);
  const [supplierForm, setSupplierForm] = useState(emptySupplierForm);
  const [supplierBaseline, setSupplierBaseline] = useState(emptySupplierForm);
  const [supplierInvalid, setSupplierInvalid] = useState(false);
  const [packingForm, setPackingForm] = useState(emptyPackingForm);
  const [packingBaseline, setPackingBaseline] = useState(emptyPackingForm);
  const [packingInvalid, setPackingInvalid] = useState(false);
  const packingDirty =
    packingInvalid ||
    numericSnapshot(packingForm) !== numericSnapshot(packingBaseline);
  const supplierDirty =
    supplierInvalid ||
    supplierSnapshot(supplierForm) !== supplierSnapshot(supplierBaseline);
  const editDirty =
    editingSupplier !== null &&
    supplierSnapshot(editForm) !== supplierSnapshot(editBaseline);
  const replacementDirty =
    replacingSupplier !== null && replacementSupplierId !== "";
  const [notesBaseline, setNotesBaseline] = useState("");
  const notesDirty = notes !== notesBaseline;
  const currentDraft = useRef({
    notesDirty,
    supplierDirty,
    packingDirty,
    supplierId: supplierForm.supplier_id,
  });
  currentDraft.current = {
    notesDirty,
    supplierDirty,
    packingDirty,
    supplierId: supplierForm.supplier_id,
  };
  const hydrated = useRef(false);
  const loadVersion = useRef(0);
  const [message, setMessage] = useState("");
  const [costDirty, setCostDirty] = useState(false);
  const [costDate, setCostDate] = useState<string | null>(null);
  const costFormRef = useRef<HTMLFormElement | null>(null);
  useEffect(() => {
    setCostDate(null);
  }, [open, product?.id]);
  useAppDraft(
    open &&
      (supplierDirty ||
        editDirty ||
        replacementDirty ||
        costDirty ||
        notesDirty ||
        packingDirty),
  );

  const loadInternal = useCallback(
    async (preferredSupplierId?: string) => {
      if (!product) return;
      const version = ++loadVersion.current;
      const [nextExtension, nextSuppliers, options] = await Promise.all([
        client.getExtension(product),
        client.getSuppliers(product),
        client.getSupplierOptions(),
      ]);
      if (version !== loadVersion.current) return;
      setExtension(nextExtension);
      if (!currentDraft.current.packingDirty) {
        const loadedPacking = packingFormFrom(nextExtension);
        setPackingForm(loadedPacking);
        setPackingBaseline(loadedPacking);
      }
      if (!currentDraft.current.notesDirty) {
        setNotes(nextExtension?.internal_notes ?? "");
      }
      if (!hydrated.current || !currentDraft.current.notesDirty) {
        setNotesBaseline(nextExtension?.internal_notes ?? "");
      }
      hydrated.current = true;
      setSuppliers(nextSuppliers);
      setSupplierOptions(options);
      const activeSuppliers = nextSuppliers.filter(
        (supplier) => supplier.active !== false,
      );
      const activeSupplier =
        activeSuppliers.find(
          (supplier) => supplier.supplier_id === preferredSupplierId,
        ) ??
        activeSuppliers.find((supplier) => supplier.preferred) ??
        (activeSuppliers.length === 1 ? activeSuppliers[0] : null);
      if (!currentDraft.current.supplierDirty) {
        setSelectedSupplier(activeSupplier);
        setSupplierForm(emptySupplierForm());
        setSupplierBaseline(emptySupplierForm());
      } else {
        // Refresh persisted linkage without replacing an in-progress form.
        const refreshedSupplier = nextSuppliers.find(
          (supplier) =>
            supplier.supplier_id === currentDraft.current.supplierId,
        );
        if (refreshedSupplier) setSelectedSupplier(refreshedSupplier);
      }
      const nextCosts = await client.getCosts(
        nextSuppliers.map((supplier) => supplier.id),
      );
      if (version === loadVersion.current) setCosts(nextCosts);
    },
    [client, product],
  );

  useEffect(() => {
    if (!open || !product) return;
    void loadInternal().catch(() => setMessage("内部采购资料暂时无法加载。"));
    return () => {
      loadVersion.current += 1;
    };
  }, [open, product, loadInternal]);

  if (!product) return null;

  const refreshCurrent = async (preferredSupplierId?: string) => {
    await refreshOverlay(product);
    await loadInternal(preferredSupplierId);
  };
  const saveNotes = async () => {
    setMessage("");
    try {
      await saveInternalNotes(client, product, extension?.id, notes, () =>
        refreshCurrent(),
      );
      setNotesBaseline(notes);
      setMessage("备注已保存。");
    } catch {
      setMessage("备注保存失败。");
    }
  };
  const submitPacking = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const submitted = packingForm;
    setMessage("");
    try {
      await savePackingDefaults(
        client,
        product,
        extension?.id,
        packingValues(submitted),
        () => refreshCurrent(),
      );
      setPackingBaseline(submitted);
      setPackingInvalid(false);
      setMessage("装箱信息已保存。");
    } catch {
      setMessage("装箱信息保存失败。");
    }
  };
  const submitSupplier = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const supplierId = supplierForm.supplier_id;
    if (!supplierId) return setMessage("请选择供应商。");
    if (suppliers.some((supplier) => supplier.supplier_id === supplierId))
      return setMessage(
        "该供应商已有历史关联，请使用编辑采购信息或更换供应商。",
      );
    setMessage("");
    try {
      await saveSupplier(
        client,
        product,
        {
          supplier_id: supplierId,
          preferred: supplierForm.preferred,
          supplier_item_number: supplierForm.supplier_item_number || undefined,
          moq: Number(supplierForm.moq) || null,
          lead_days: Number(supplierForm.lead_days) || null,
        },
        () => refreshCurrent(supplierId),
      );
      setSupplierBaseline(supplierForm);
      setSupplierForm(emptySupplierForm());
      setSupplierBaseline(emptySupplierForm());
      setMessage("供应商关联已新增。");
    } catch {
      setMessage("供应商关联保存失败。");
    }
  };
  const saveEditedSupplier = async (
    event: React.FormEvent<HTMLFormElement>,
  ) => {
    event.preventDefault();
    if (!editingSupplier) return;
    setMessage("");
    try {
      await managementClient.save({
        relationId: editingSupplier.id,
        supplierItemNumber: editForm.supplier_item_number || null,
        moq: editForm.moq === "" ? null : Number(editForm.moq),
        leadDays: editForm.lead_days === "" ? null : Number(editForm.lead_days),
        preferred: editForm.preferred,
        qtyPerCarton: editingSupplier.qty_per_carton,
        lengthCm: editingSupplier.length_cm,
        widthCm: editingSupplier.width_cm,
        heightCm: editingSupplier.height_cm,
        cartonWeightKg: editingSupplier.carton_weight_kg,
        referenceDate: editingSupplier.reference_date,
        notes: editingSupplier.notes,
      });
      setEditBaseline(editForm);
      setEditingSupplier(null);
      await refreshCurrent(editingSupplier.supplier_id);
      setMessage("采购信息已保存。");
    } catch {
      setMessage("采购信息保存失败，原关联未更改。");
    }
  };
  const replaceSupplier = async () => {
    if (!replacingSupplier || !replacementSupplierId) return;
    setMessage("");
    try {
      await managementClient.replace(
        replacingSupplier.id,
        replacementSupplierId,
        replacementPreferred,
      );
      const targetId = replacementSupplierId;
      setReplacingSupplier(null);
      setReplacementSupplierId("");
      await refreshCurrent(targetId);
      setMessage("供应商已更换，原关联及成本历史已保留。");
    } catch (error) {
      setMessage(
        error instanceof ProductSupplierActionError &&
          error.code === "ALREADY_LINKED"
          ? "该供应商已经关联此产品。"
          : "更换供应商失败，原关联未更改。",
      );
    }
  };
  const removeSupplier = async (supplier: DrawerSupplier) => {
    if (
      !window.confirm(
        `确定删除 ${supplier.supplier_name ?? supplier.supplier_id} 与此产品的关联吗？供应商主档不会删除。`,
      )
    )
      return;
    setMessage("");
    try {
      await managementClient.remove(supplier.id);
      if (selectedSupplier?.id === supplier.id) setSelectedSupplier(null);
      await refreshCurrent();
      setMessage("供应商关联已删除；供应商主档仍保留。");
    } catch (error) {
      setMessage(
        error instanceof ProductSupplierActionError &&
          error.code === "HAS_COST_HISTORY"
          ? `该关联已有 ${error.costHistoryCount ?? 1} 条成本历史，不能删除。`
          : "删除关联失败，原关联未更改。",
      );
    }
  };
  const submitCost = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!selectedSupplier) return setMessage("请先选择供应商关联。");
    const formElement = event.currentTarget;
    const submittedSnapshot = costSnapshot(formElement);
    const form = new FormData(formElement);
    setMessage("");
    try {
      await addCostHistory(client, selectedSupplier.id, {
        cost: Number(form.get("cost")),
        currency: String(form.get("currency") ?? "USD"),
        effective_date: String(form.get("effective_date")),
        source_type: costSourceValue(form.get("source_type")),
      });
      await loadInternal();
      if (costSnapshot(formElement) === submittedSnapshot) {
        formElement.reset();
        setCostDirty(false);
      }
      setMessage("参考成本已保存。");
    } catch {
      setMessage("参考成本保存失败。");
    }
  };

  return (
    <Sheet
      open={open}
      onOpenChange={(nextOpen) => {
        if (
          !nextOpen &&
          (supplierDirty ||
            editDirty ||
            replacementDirty ||
            packingDirty ||
            notesDirty ||
            costDirty) &&
          !window.confirm("有未保存的修改，是否放弃？")
        )
          return;
        onOpenChange(nextOpen);
      }}
    >
      <SheetContent
        side="right"
        className="ds-detail-drawer w-full overflow-y-auto sm:max-w-3xl"
      >
        <SheetHeader>
          <SheetTitle>{productText(product.name)}</SheetTitle>
          <SheetDescription>
            名称、图片和参数随官网更新，采购资料保存在 CRM。
          </SheetDescription>
        </SheetHeader>
        <ProductDrawerFacts
          suppliers={suppliers}
          costs={costs}
          packing={packingBaseline}
        />
        <section
          className="mx-4 space-y-3 rounded-xl border p-4"
          aria-label="产品详情"
        >
          <ProductCandidateImage
            sku={product.sku ?? ""}
            candidates={
              imageCandidates ?? (resolvedImageUrl ? [resolvedImageUrl] : [])
            }
            websiteUrl={websiteImageUrl}
            alt={`${product.sku ?? "未命名"} 产品图片`}
            sizeClassName="h-32 w-32"
            emptyLabel="暂无产品图片"
          />
          {(product.images?.length ?? 0) > 1 || product.colors?.length ? (
            <div className="flex flex-wrap gap-2" aria-label="产品相册和颜色">
              {[
                ...(product.images ?? []).map(({ url }, i) => ({
                  url,
                  label: "主图 " + (i + 1),
                })),
                ...(product.colors ?? []).map(({ name, image }, i) => ({
                  url: image.url,
                  label: productText(name) || "颜色 " + (i + 1),
                })),
              ].map(
                ({ url, label }, i) =>
                  url && (
                    <a
                      key={i}
                      href={url}
                      target="_blank"
                      rel="noreferrer"
                      title={label}
                      className="block max-w-20 text-center text-xs"
                    >
                      <img
                        alt={label}
                        src={url}
                        loading="lazy"
                        width={64}
                        height={64}
                        className="mx-auto size-16 rounded border object-contain"
                      />
                      <span className="block truncate">{label}</span>
                    </a>
                  ),
              )}
            </div>
          ) : null}
          <dl className="grid grid-cols-2 gap-2 text-sm">
            <dt>货号</dt>
            <dd>{product.sku ?? "—"}</dd>
            <dt>中文名</dt>
            <dd>{product.name?.zh ?? "—"}</dd>
            <dt>英文名</dt>
            <dd>{product.name?.en ?? "—"}</dd>
            <dt>西语名</dt>
            <dd>{product.name?.es ?? "—"}</dd>
            <dt>分类</dt>
            <dd>{productText(product.category?.title)}</dd>
            <dt>起订量</dt>
            <dd>
              {product.moqQuantity == null
                ? "待确认"
                : [product.moqQuantity, productText(product.moqUnit)].join(" ")}
            </dd>
            {product.powerSupply &&
              Object.values(product.powerSupply).some(Boolean) && (
                <>
                  <dt>供电方式</dt>
                  <dd>{productText(product.powerSupply)}</dd>
                </>
              )}
            <dt>包装</dt>
            <dd>{productText(product.packaging)}</dd>
            <dt>每箱数量</dt>
            <dd>{product.cartonQty ?? "—"}</dd>
            <dt>发布状态</dt>
            <dd>{product.isPublished ? "已发布" : "未发布"}</dd>
          </dl>
          <div>
            <p className="font-medium">产品参数</p>
            {product.parameters?.length ? (
              <ul>
                {product.parameters.map((parameter, index) => (
                  <li key={index}>
                    {productText(parameter.label)}：
                    {fieldValue(parameter.value)}
                  </li>
                ))}
              </ul>
            ) : (
              <p>—</p>
            )}
          </div>
        </section>
        <section
          className="space-y-4 p-4 [&>*]:rounded-xl [&>*]:border [&>*]:p-4"
          aria-label="内部采购资料"
        >
          <div className="space-y-2">
            <label htmlFor="internal-notes">产品备注</label>
            <Textarea
              id="internal-notes"
              value={notes}
              onChange={(event) => setNotes(event.target.value)}
            />
            <Button type="button" onClick={saveNotes}>
              保存备注
            </Button>
          </div>
          <form
            aria-label="产品装箱信息"
            className="space-y-2"
            onInput={(event) =>
              setPackingInvalid(hasInvalidNumericInput(event.currentTarget))
            }
            onSubmit={submitPacking}
          >
            <h3 className="font-medium">产品装箱信息</h3>
            <p className="text-sm text-muted-foreground">
              产品默认装箱数据，不需要供应商。
            </p>
            <div className="grid grid-cols-2 gap-2">
              {(
                [
                  ["qty_per_carton", "每箱数量"],
                  ["length_cm", "长(cm)"],
                  ["width_cm", "宽(cm)"],
                  ["height_cm", "高(cm)"],
                  ["carton_weight_kg", "单箱重量(kg)"],
                ] as const
              ).map(([name, label]) => (
                <label className="block space-y-1" key={name}>
                  <span>{label}</span>
                  <Input
                    name={name}
                    type="number"
                    step="any"
                    min={name === "qty_per_carton" ? "0.0001" : "0"}
                    value={packingForm[name]}
                    onChange={(event) =>
                      setPackingForm((current) => ({
                        ...current,
                        [name]: event.target.value,
                      }))
                    }
                  />
                </label>
              ))}
            </div>
            <div className="flex gap-2">
              <Button type="submit">保存装箱信息</Button>
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  setPackingForm(packingBaseline);
                  setPackingInvalid(false);
                }}
              >
                取消/恢复
              </Button>
            </div>
          </form>
          <div className="space-y-2">
            <h3 className="font-medium">供应商采购信息</h3>
            <p className="text-sm text-muted-foreground">
              供应商货号、起订量、交期等信息按供应商独立维护。已有供应商箱规保留为可选覆盖值。
            </p>
            {suppliers.some((supplier) => supplier.active !== false) ? (
              <ul>
                {suppliers
                  .filter((supplier) => supplier.active !== false)
                  .map((supplier) => (
                    <li key={supplier.id} className="space-y-2 border-b py-2">
                      <span>
                        {supplier.supplier_name ?? supplier.supplier_id}
                        {supplier.preferred ? "（首选供应商）" : ""} ·
                        供应商覆盖值（可选）：每箱数量{" "}
                        {supplier.qty_per_carton ?? "—"} · 箱规{" "}
                        {supplier.length_cm != null &&
                        supplier.width_cm != null &&
                        supplier.height_cm != null
                          ? `${supplier.length_cm} × ${supplier.width_cm} × ${supplier.height_cm} cm`
                          : "—"}{" "}
                        · 重量 {supplier.carton_weight_kg ?? "—"} kg ·
                        供应商货号 {supplier.supplier_item_number ?? "—"} ·
                        起订量 {supplier.moq ?? "—"} · 交期{" "}
                        {supplier.lead_days ?? "—"} 天
                      </span>
                      <div className="flex flex-wrap gap-2">
                        <Button
                          type="button"
                          variant="outline"
                          onClick={() => {
                            setSelectedSupplier(supplier);
                            setEditingSupplier(supplier);
                            setEditForm(supplierFormFrom(supplier));
                            setEditBaseline(supplierFormFrom(supplier));
                            setReplacingSupplier(null);
                          }}
                        >
                          编辑采购信息
                        </Button>
                        <Button
                          type="button"
                          variant="outline"
                          onClick={() => {
                            setReplacingSupplier(supplier);
                            setReplacementSupplierId("");
                            setReplacementPreferred(
                              Boolean(supplier.preferred),
                            );
                            setEditingSupplier(null);
                          }}
                        >
                          更换供应商
                        </Button>
                        <Button
                          type="button"
                          variant="destructive"
                          onClick={() => void removeSupplier(supplier)}
                        >
                          删除关联
                        </Button>
                      </div>
                    </li>
                  ))}
              </ul>
            ) : (
              <p>—</p>
            )}
            {suppliers.some((supplier) => supplier.active === false) && (
              <div aria-label="已停用供应商关联">
                <h4 className="font-medium">已停用的历史关联</h4>
                <ul>
                  {suppliers
                    .filter((supplier) => supplier.active === false)
                    .map((supplier) => (
                      <li key={supplier.id}>
                        {supplier.supplier_name ?? supplier.supplier_id} ·
                        供应商货号 {supplier.supplier_item_number ?? "—"} ·
                        起订量 {supplier.moq ?? "—"} · 交期{" "}
                        {supplier.lead_days ?? "—"} 天
                      </li>
                    ))}
                </ul>
              </div>
            )}
            {editingSupplier && (
              <form
                aria-label="编辑采购信息"
                className="space-y-2 rounded border p-3"
                onSubmit={saveEditedSupplier}
              >
                <p>
                  当前供应商：
                  {editingSupplier.supplier_name ?? editingSupplier.supplier_id}
                </p>
                <label className="block space-y-1">
                  <span>编辑供应商货号</span>
                  <Input
                    value={editForm.supplier_item_number}
                    onChange={(event) =>
                      setEditForm((form) => ({
                        ...form,
                        supplier_item_number: event.target.value,
                      }))
                    }
                  />
                </label>
                <label className="block space-y-1">
                  <span>编辑供应商起订量</span>
                  <Input
                    type="number"
                    min="0"
                    value={editForm.moq}
                    onChange={(event) =>
                      setEditForm((form) => ({
                        ...form,
                        moq: event.target.value,
                      }))
                    }
                  />
                </label>
                <label className="block space-y-1">
                  <span>编辑交期</span>
                  <Input
                    type="number"
                    min="0"
                    step="1"
                    value={editForm.lead_days}
                    onChange={(event) =>
                      setEditForm((form) => ({
                        ...form,
                        lead_days: event.target.value,
                      }))
                    }
                  />
                </label>
                <label className="flex gap-2">
                  <input
                    type="checkbox"
                    checked={editForm.preferred}
                    onChange={(event) =>
                      setEditForm((form) => ({
                        ...form,
                        preferred: event.target.checked,
                      }))
                    }
                  />
                  编辑首选供应商
                </label>
                <div className="flex gap-2">
                  <Button type="submit">保存采购信息</Button>
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => {
                      setEditingSupplier(null);
                      setEditForm(editBaseline);
                    }}
                  >
                    取消编辑
                  </Button>
                </div>
              </form>
            )}
            {replacingSupplier && (
              <div
                role="group"
                aria-label="更换供应商"
                className="space-y-2 rounded border p-3"
              >
                <p>
                  原供应商：
                  {replacingSupplier.supplier_name ??
                    replacingSupplier.supplier_id}
                  。原关联及成本历史会保留为停用状态。
                </p>
                <label className="block space-y-1">
                  <span>目标供应商</span>
                  <select
                    aria-label="目标供应商"
                    value={replacementSupplierId}
                    onChange={(event) =>
                      setReplacementSupplierId(event.target.value)
                    }
                  >
                    <option value="">选择目标供应商</option>
                    {supplierOptions
                      .filter(
                        (option) => option.id !== replacingSupplier.supplier_id,
                      )
                      .map((option) => (
                        <option key={option.id} value={option.id}>
                          {option.name}
                        </option>
                      ))}
                  </select>
                </label>
                <label className="flex gap-2">
                  <input
                    type="checkbox"
                    checked={replacementPreferred}
                    onChange={(event) =>
                      setReplacementPreferred(event.target.checked)
                    }
                  />
                  设为首选供应商
                </label>
                <div className="flex gap-2">
                  <Button
                    type="button"
                    disabled={!replacementSupplierId}
                    onClick={() => void replaceSupplier()}
                  >
                    确认更换供应商
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => {
                      setReplacingSupplier(null);
                      setReplacementSupplierId("");
                    }}
                  >
                    取消更换
                  </Button>
                </div>
              </div>
            )}
            <form
              ref={costFormRef}
              onInput={(event) =>
                setSupplierInvalid(hasInvalidNumericInput(event.currentTarget))
              }
              onSubmit={submitSupplier}
              className="space-y-2"
            >
              <h4 className="font-medium">新增供应商关联</h4>
              <label className="block space-y-1">
                <span>供应商</span>
                <select
                  aria-label="供应商"
                  name="supplier_id"
                  value={supplierForm.supplier_id}
                  onChange={(event) => {
                    setSupplierInvalid(false);
                    const nextSupplier = suppliers.find(
                      (supplier) => supplier.supplier_id === event.target.value,
                    );
                    setSelectedSupplier(nextSupplier ?? null);
                    const nextForm = {
                      ...emptySupplierForm(),
                      supplier_id: event.target.value,
                    };
                    setSupplierForm(nextForm);
                    setSupplierBaseline(nextForm);
                  }}
                >
                  <option value="">选择供应商</option>
                  {supplierOptions.map((supplier) => (
                    <option key={supplier.id} value={supplier.id}>
                      {supplier.name}
                    </option>
                  ))}
                </select>
              </label>
              {[
                [
                  "supplier_item_number",
                  "供应商货号",
                  selectedSupplier?.supplier_item_number ?? "",
                ],
                ["moq", "供应商起订量", selectedSupplier?.moq ?? ""],
                ["lead_days", "交期", selectedSupplier?.lead_days ?? ""],
              ].map(([name, label]) => (
                <label className="block space-y-1" key={name}>
                  <span>{label}</span>
                  <Input
                    name={String(name)}
                    type={name === "supplier_item_number" ? "text" : "number"}
                    disabled={
                      !supplierForm.supplier_id ||
                      suppliers.some(
                        (supplier) =>
                          supplier.supplier_id === supplierForm.supplier_id,
                      )
                    }
                    value={
                      supplierForm[name as keyof typeof supplierForm] as string
                    }
                    onChange={(event) => {
                      setSupplierForm((current) => ({
                        ...current,
                        [name]: event.target.value,
                      }));
                    }}
                  />
                </label>
              ))}
              <label className="flex items-center gap-2">
                <input
                  name="preferred"
                  type="checkbox"
                  disabled={
                    !supplierForm.supplier_id ||
                    suppliers.some(
                      (supplier) =>
                        supplier.supplier_id === supplierForm.supplier_id,
                    )
                  }
                  checked={supplierForm.preferred}
                  onChange={(event) => {
                    setSupplierForm((current) => ({
                      ...current,
                      preferred: event.target.checked,
                    }));
                  }}
                />{" "}
                首选供应商
              </label>
              <Button
                type="submit"
                disabled={
                  !supplierForm.supplier_id ||
                  suppliers.some(
                    (supplier) =>
                      supplier.supplier_id === supplierForm.supplier_id,
                  )
                }
              >
                新增并保存供应商关联
              </Button>
            </form>
          </div>
          <div className="space-y-2">
            <h3 className="font-medium">参考成本 / 成本历史</h3>
            {costs.length ? (
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-left text-muted-foreground">
                    <th className="py-1 font-medium">生效日期</th>
                    <th className="py-1 text-right font-medium">成本</th>
                    <th className="py-1 pl-4 font-medium">来源</th>
                  </tr>
                </thead>
                <tbody>
                  {[...costs]
                    .sort((a, b) =>
                      b.effective_date.localeCompare(a.effective_date),
                    )
                    .map((cost) => (
                      <tr key={cost.id} className="border-t">
                        <td className="py-1 tabular-nums">
                          {cost.effective_date}
                        </td>
                        <td className="py-1 text-right tabular-nums">
                          {cost.currency} {cost.cost}
                        </td>
                        <td className="py-1 pl-4">
                          {costSourceLabel(cost.source_type)}
                        </td>
                      </tr>
                    ))}
                </tbody>
              </table>
            ) : (
              <p>—</p>
            )}
            <form
              ref={costFormRef}
              onInput={(event) =>
                setCostDirty(
                  costSnapshot(event.currentTarget) !== emptyCostSnapshot,
                )
              }
              onReset={() => {
                setCostDirty(false);
                setCostDate(null);
              }}
              onSubmit={submitCost}
              className="space-y-2"
            >
              <p>
                {selectedSupplier
                  ? `当前供应商：${selectedSupplier.supplier_name ?? selectedSupplier.supplier_id}`
                  : "选择上方供应商后，可编辑并新增参考成本。"}
              </p>
              <Input
                name="cost"
                type="number"
                step="0.01"
                placeholder="参考成本"
              />
              <Input name="currency" defaultValue="USD" placeholder="币种" />
              <RomikuDatePicker
                name="effective_date"
                label="成本生效日期"
                value={costDate}
                required
                onChange={(value) => {
                  setCostDate(value);
                  if (costFormRef.current)
                    setCostDirty(
                      costSnapshot(costFormRef.current, value ?? "") !==
                        emptyCostSnapshot,
                    );
                }}
              />
              <Input
                name="source_type"
                defaultValue="手动"
                placeholder="来源类型"
              />
              <Button type="submit">新增参考成本</Button>
            </form>
          </div>
          {message && <p role="status">{message}</p>}
        </section>
      </SheetContent>
    </Sheet>
  );
};
