"use client";
// The bar that appears once rows are checked: how many, Add tag and Remove tag (both TagPickers, each
// change saved at once with Undo; "Tagged 7 of 9" when some writes are refused), and Clear.
// Wide screens: it sticks to the bottom of the list. Phones: fixed above the tab bar.
import { ChevronDown, Tag as TagIcon, X } from "lucide-react";
import { Button, Kbd, cx } from "@/ui";
import { TagPicker } from "./TagPicker";

export type BulkBarProps = {
  ids: string[];
  /** Whether the checked companies carry a tag: all of them, some, or none. */
  assignedOf: (tagId: string) => boolean | "some";
  onClear: () => void;
  className?: string;
};

export function BulkBar({ ids, assignedOf, onClear, className }: BulkBarProps) {
  const n = ids.length;
  if (!n) return null;
  return (
    <div
      role="region"
      aria-label="Checked companies"
      className={cx(
        "iv-glass-thick z-30 flex items-center gap-2 rounded-full py-1.5 pr-1.5 pl-4 max-sm:gap-1",
        "shadow-[0_0_0_0.5px_rgba(15,23,42,0.1),0_1px_0_rgba(255,255,255,0.9)_inset,0_16px_40px_rgba(15,23,42,0.18)]",
        "fixed inset-x-4 bottom-[calc(var(--tabbar-h)+12px+env(safe-area-inset-bottom))] md:sticky md:inset-x-auto md:bottom-6 md:mx-auto md:w-fit",
        className,
      )}
    >
      {/* The teal accent: the selection is what the next action applies to. */}
      <span aria-hidden className="size-2 shrink-0 rounded-full bg-accent-vivid max-sm:hidden" />
      <p aria-live="polite" className="iv-num min-w-0 shrink truncate text-small font-semibold text-ink">
        {n} selected
      </p>
      <span className="ml-auto flex shrink-0 items-center gap-1">
        <TagPicker
          companyIds={ids}
          assigned={assignedOf}
          mode="add"
          align="end"
          label={`Add a tag to ${n} ${n === 1 ? "company" : "companies"}`}
          trigger={(open) => (
            <Button size="sm" icon={TagIcon} onClick={open} aria-label="Add a tag" className="max-sm:px-2.5 [&>svg]:text-accent">
              <span className="inline-flex items-center gap-1">
                <span className="max-sm:hidden">Add tag</span>
                <span className="sm:hidden">Add</span>
                <ChevronDown aria-hidden size={14} className="-mr-1" />
              </span>
            </Button>
          )}
        />
        <TagPicker
          companyIds={ids}
          assigned={assignedOf}
          mode="remove"
          align="end"
          label={`Remove a tag from ${n} ${n === 1 ? "company" : "companies"}`}
          trigger={(open) => (
            <Button size="sm" variant="quiet" onClick={open} aria-label="Remove a tag" className="max-sm:px-2.5">
              <span className="inline-flex items-center gap-1">
                <span className="max-sm:hidden">Remove tag</span>
                <span className="sm:hidden">Remove</span>
                <ChevronDown aria-hidden size={14} className="-mr-1" />
              </span>
            </Button>
          )}
        />
        <Button size="sm" variant="quiet" icon={X} onClick={onClear} aria-label="Clear the selection" className="max-sm:px-2.5">
          <span className="max-sm:sr-only">Clear</span>
        </Button>
        <Kbd aria-hidden className="mr-1.5 max-md:hidden">
          Esc
        </Kbd>
      </span>
    </div>
  );
}
