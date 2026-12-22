import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { useDataProvider, type Identifier } from "ra-core";
import { PackageOpen, Tags } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { EffectiveMark } from "../marking/InstructionLabelsEditor";
import { markingLabels } from "../marking/markingAssets";
import {
  customerMarkingProfile,
  type Mark,
  type MarkingProfile,
} from "../marking/markingProfile";

const groups = {
  唛头: ["front_mark", "side_mark"],
  小标签: ["small_label"],
} as const;
type Group = keyof typeof groups;
type MarkKey = (typeof groups)[Group][number];
type ImportData = { name: string; keys: MarkKey[]; marks: MarkingProfile };

function usable(mark: Mark) {
  return mark.mode === "image"
    ? !!mark.image_asset
    : mark.mode === "text" && !!mark.text.trim();
}

export function CustomerMarkImport({
  customerId,
  value,
  onImport,
}: {
  customerId?: Identifier | null;
  value: MarkingProfile;
  onImport: (patch: Partial<Pick<MarkingProfile, MarkKey>>) => void;
}) {
  const provider = useDataProvider();
  const [notice, setNotice] = useState("");
  const [pending, setPending] = useState<ImportData | null>(null);
  const read = useMutation({
    mutationFn: async (group: Group): Promise<ImportData> => {
      if (!customerId) throw new Error("Missing customer");
      const { data } = await provider.getOne("romiku_formal_customers", {
        id: customerId,
      });
      if (String(data.id) !== String(customerId))
        throw new Error("Customer mismatch");
      const marks = customerMarkingProfile(data);
      const keys = groups[group].filter((key) => usable(marks[key]));
      return { name: data.name || "当前客户", keys, marks };
    },
    retry: false,
  });

  function apply({ keys, marks }: ImportData) {
    const patch: Partial<Pick<MarkingProfile, MarkKey>> = {};
    for (const key of keys) patch[key] = marks[key];
    onImport(patch);
    setPending(null);
    setNotice(
      `已导入${keys.map((key) => markingLabels[key]).join("、")}，保存生产单后生效。`,
    );
  }

  function load(group: Group) {
    setNotice("");
    read.mutate(group, {
      onSuccess(result) {
        if (!result.keys.length) {
          setNotice(`该客户暂未保存${group}资料`);
          return;
        }
        // Inactive fields may still hold text or an uploaded image.
        if (
          result.keys.some(
            (key) => value[key].text.trim() || value[key].image_asset,
          )
        )
          setPending(result);
        else apply(result);
      },
      onError: () => setNotice("无法读取客户档案，请检查权限或网络后重试。"),
    });
  }

  function cancel() {
    read.reset();
    setPending(null);
  }
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Button
        type="button"
        size="sm"
        variant="outline"
        disabled={!customerId || read.isPending}
        onClick={() => load("唛头")}
      >
        <PackageOpen aria-hidden="true" className="text-violet-600" />
        导入客户唛头
      </Button>
      <Button
        type="button"
        size="sm"
        variant="outline"
        disabled={!customerId || read.isPending}
        onClick={() => load("小标签")}
      >
        <Tags aria-hidden="true" className="text-violet-600" />
        导入客户小标签
      </Button>
      <span role="status" className="text-sm text-muted-foreground">
        {!customerId ? "订单未关联正式客户，可手动填写。" : notice}
      </span>
      <Dialog
        open={read.isPending || !!pending}
        onOpenChange={(open) => {
          if (!open) cancel();
        }}
      >
        <DialogContent className="max-h-[85dvh] overflow-auto">
          <DialogHeader>
            <DialogTitle>
              {pending ? "确认覆盖生产单资料？" : "正在读取客户档案…"}
            </DialogTitle>
            <DialogDescription>
              {pending
                ? `仅将本单的${pending.keys.map((key) => markingLabels[key]).join("、")}替换为「${pending.name}」的以下资料。其他内容保持不变。`
                : "正在读取所选资料，可随时取消。"}
            </DialogDescription>
          </DialogHeader>
          {pending && (
            <div className="space-y-2 rounded-xl bg-violet-50 p-4 text-sm break-words">
              {pending.keys.map((key) => (
                <EffectiveMark
                  key={key}
                  label={markingLabels[key]}
                  mark={pending.marks[key]}
                />
              ))}
            </div>
          )}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={cancel}>
              取消导入
            </Button>
            {pending && (
              <Button type="button" onClick={() => apply(pending)}>
                确认覆盖
              </Button>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
