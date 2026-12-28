import { Ship } from "lucide-react";
export function Unlinked() {
  return (
    <div className="rounded-xl border bg-muted/40 p-5 text-sm">
      <div className="flex items-center gap-2 font-semibold">
        <Ship size={18} />
        此客户尚未关联海关明细
      </div>
      <p className="mt-2">此档案尚未核验进口记录，不参与采购评分。</p>
    </div>
  );
}
