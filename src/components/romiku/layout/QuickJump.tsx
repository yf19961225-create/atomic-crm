import { useEffect, useState } from "react";
import { useNavigate } from "react-router";
import { SearchIcon } from "lucide-react";
import {
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import { romikuNavigation } from "../routes/navigation";

const isMac =
  typeof navigator !== "undefined" &&
  /Mac|iPhone|iPad/.test(navigator.platform);
export const quickJumpShortcut = isMac ? "⌘K" : "Ctrl K";

/**
 * Ctrl K / ⌘K from any page: jump to a page by name, or search every
 * business record for the typed text.
 */
export function QuickJump() {
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key.toLowerCase() === "k" && (event.metaKey || event.ctrlKey)) {
        event.preventDefault();
        setOpen((current) => !current);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  const go = (path: string) => {
    setOpen(false);
    setText("");
    navigate(path);
  };
  const query = text.trim();
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="mx-2 flex items-center justify-between gap-2 rounded-md border bg-background px-2.5 py-1.5 text-left text-sm text-muted-foreground group-data-[collapsible=icon]:hidden"
      >
        <span className="inline-flex items-center gap-1.5">
          <SearchIcon aria-hidden="true" className="size-4" />
          快速跳转
        </span>
        <kbd className="rounded border px-1 text-xs">{quickJumpShortcut}</kbd>
      </button>
      <CommandDialog
        open={open}
        onOpenChange={setOpen}
        title="快速跳转"
        description="输入页面名称跳转，或搜索单号、客户、邮箱"
      >
        <CommandInput
          placeholder="搜单号、客户、邮箱，或输入页面名…"
          value={text}
          onValueChange={setText}
        />
        <CommandList>
          <CommandEmpty>没有匹配的页面。</CommandEmpty>
          {query && (
            <CommandGroup heading="搜索">
              <CommandItem
                value={`搜索 ${query}`}
                onSelect={() => go(`/search?q=${encodeURIComponent(query)}`)}
              >
                <SearchIcon aria-hidden="true" />
                在全部记录里搜索“{query}”
              </CommandItem>
            </CommandGroup>
          )}
          <CommandGroup heading="页面">
            {romikuNavigation.map((item) => (
              <CommandItem
                key={item.path}
                value={item.label}
                onSelect={() => go(item.path)}
              >
                <item.icon aria-hidden="true" />
                {item.label}
              </CommandItem>
            ))}
          </CommandGroup>
        </CommandList>
      </CommandDialog>
    </>
  );
}
