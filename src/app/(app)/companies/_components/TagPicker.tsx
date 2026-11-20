"use client";
// Puts tags on companies and takes them off: one company (a row's "+ Tag", the panel) or several (the
// bulk bar). A search box is focused on open; ↑/↓ move, Enter toggles the highlighted tag, and Enter on
// a name no tag has offers Create "name", which makes the tag and puts it on. Each change is saved at
// once and confirmed by a toast with Undo.
//
// Why not the Popover from "@/ui": that one opens only from its own button, and this one must also
// open from a key press on a row (`t`) and hand its trigger an open() to call. The panel is drawn in a
// Headless UI Portal, so inside the company Sheet it still counts as part of the Sheet: clicks in it do
// not close the Sheet and the Sheet's focus trap lets the search box have focus. It looks like the
// "@/ui" Popover (thick glass, 20px corners).
import { Portal } from "@headlessui/react";
import { Check, Minus, Plus } from "lucide-react";
import { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { controlClass, cx, useToast } from "@/ui";
import { createTag, listTags, setCompanyTags, tagCompanies, type CompanyTag } from "../_lib/companies";

export type TagPickerProps = {
  /** The companies the tags go on: one, or a selection. */
  companyIds: string[];
  /** Which tags they carry: a set for one company, or a test per tag ('some' when only part of a selection has it). */
  assigned: ReadonlySet<string> | ((tagId: string) => boolean | "some");
  /** Called after every saved change (and after an Undo). */
  onChanged?: () => void;
  /** The button that opens it. Call open() from its onClick. */
  trigger: (open: () => void) => ReactNode;
  /** Which edge of the trigger the panel lines up with. */
  align?: "start" | "end";
  /**
   * toggle (default): Enter puts the tag on every company, or takes it off when all of them have it.
   * add: Enter only puts it on (the bulk bar's Add tag). remove: lists only the tags some of them
   * carry, and Enter takes it off every company (the bulk bar's Remove tag).
   */
  mode?: "toggle" | "add" | "remove";
  /** The panel's name for screen readers. */
  label?: string;
};

type Option = { kind: "tag"; tag: CompanyTag } | { kind: "create"; name: string };

const norm = (s: string) => s.trim().toLowerCase();

/** Options listed at a time; typing narrows the rest. */
const MAX_OPTIONS = 60;

const PANEL_WIDTH = 320;

type Place = { left: number; width: number; top?: number; bottom?: number; maxHeight: number };

/** Below the trigger, or above it when there is more room there; always inside the window. */
function placeNear(el: HTMLElement, align: "start" | "end"): Place {
  const r = el.getBoundingClientRect();
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const width = Math.min(PANEL_WIDTH, vw - 16);
  const left = Math.min(Math.max(8, align === "end" ? r.right - width : r.left), vw - 8 - width);
  const below = vh - r.bottom - 14;
  const above = r.top - 14;
  if (below < 280 && above > below) return { left, width, bottom: vh - r.top + 6, maxHeight: Math.max(160, above) };
  return { left, width, top: r.bottom + 6, maxHeight: Math.max(160, below) };
}

export function TagPicker({ companyIds, assigned, onChanged, trigger, align = "start", mode = "toggle", label }: TagPickerProps) {
  const { show } = useToast();
  const id = useId();
  const anchor = useRef<HTMLSpanElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const [open, setOpen] = useState(false);
  const [place, setPlace] = useState<Place | null>(null);
  const [tags, setTags] = useState<CompanyTag[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  // What this picker has just changed, until the page's own data catches up (it refetches after each write).
  const [overlay, setOverlay] = useState<ReadonlyMap<string, boolean | "some">>(new Map());
  const [pending, setPending] = useState<ReadonlySet<string>>(new Set());
  const ids = useMemo(() => [...new Set(companyIds)], [companyIds]);
  const many = ids.length > 1;

  const base = useCallback(
    (tagId: string): boolean | "some" => (typeof assigned === "function" ? assigned(tagId) : assigned.has(tagId)),
    [assigned],
  );
  const stateOf = (tagId: string): boolean | "some" => (overlay.has(tagId) ? overlay.get(tagId)! : base(tagId));

  const close = useCallback((refocus: boolean) => {
    setOpen(false);
    if (refocus) {
      // Back to the trigger, so the keyboard carries on from where it opened.
      const t = anchor.current?.querySelector<HTMLElement>("button, [tabindex]");
      t?.focus();
    }
  }, []);

  // The trigger toggles: a second press on it closes the panel.
  const toggleOpen = useCallback(() => {
    if (open) {
      setOpen(false);
      return;
    }
    setQuery("");
    setActive(0);
    setOverlay(new Map());
    setLoadError(null);
    setOpen(true);
  }, [open]);

  // The tags, fresh on every opening (they are shared, so someone else may have added one).
  useEffect(() => {
    if (!open) return;
    let live = true;
    listTags()
      .then((t) => live && setTags(t))
      .catch((e) => live && setLoadError(e instanceof Error ? e.message : "The tags did not load."));
    return () => {
      live = false;
    };
  }, [open]);

  // Place the panel by its trigger, and keep it there while the page scrolls or resizes.
  useLayoutEffect(() => {
    if (!open) return;
    const update = () => anchor.current && setPlace(placeNear(anchor.current, align));
    update();
    window.addEventListener("resize", update);
    window.addEventListener("scroll", update, true);
    return () => {
      window.removeEventListener("resize", update);
      window.removeEventListener("scroll", update, true);
    };
  }, [open, align]);

  useEffect(() => {
    if (!open || !place) return;
    input.current?.focus({ preventScroll: true });
  }, [open, place]);

  // A press outside closes it (the trigger toggles it itself). Focus leaving it by Tab closes it too.
  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      const t = e.target as Node;
      if (panel.current?.contains(t) || anchor.current?.contains(t)) return;
      close(false);
    };
    const onFocus = (e: FocusEvent) => {
      const t = e.target as Node;
      if (panel.current?.contains(t) || anchor.current?.contains(t)) return;
      close(false);
    };
    document.addEventListener("pointerdown", onDown, true);
    document.addEventListener("focusin", onFocus);
    return () => {
      document.removeEventListener("pointerdown", onDown, true);
      document.removeEventListener("focusin", onFocus);
    };
  }, [open, close]);

  const options = useMemo<Option[]>(() => {
    const q = norm(query);
    const all = tags ?? [];
    const visible = all.filter((t) => (!q || norm(t.name).includes(q)) && (mode !== "remove" || base(t.id) !== false));
    const out: Option[] = visible.slice(0, MAX_OPTIONS).map((tag) => ({ kind: "tag", tag }));
    // Enter on a name no tag has makes it, so nobody ends up with "Fintech" and "fintech".
    if (mode !== "remove" && q && !all.some((t) => norm(t.name) === q)) out.push({ kind: "create", name: query.trim() });
    return out;
  }, [tags, query, mode, base]);

  useEffect(() => {
    setActive((a) => Math.min(a, Math.max(0, options.length - 1)));
  }, [options.length]);

  useEffect(() => {
    listRef.current?.querySelector<HTMLElement>(`[data-index="${active}"]`)?.scrollIntoView({ block: "nearest" });
  }, [active]);

  const failed = (e: unknown, fallback: string) => show({ kind: "error", text: e instanceof Error ? e.message : fallback });

  /** Puts the tag on (`on`) or takes it off every company, with a toast that can undo exactly that. */
  const write = async (tag: CompanyTag, on: boolean) => {
    setPending((p) => new Set(p).add(tag.id));
    try {
      if (!many) {
        const companyId = ids[0];
        const d = await setCompanyTags(companyId, on ? [tag.id] : [], on ? [] : [tag.id]);
        setOverlay((m) => new Map(m).set(tag.id, on));
        onChanged?.();
        const did = d.added.length + d.removed.length > 0;
        show({
          text: on ? `${tag.name} added.` : `${tag.name} removed.`,
          action: did
            ? {
                label: "Undo",
                run: () =>
                  setCompanyTags(companyId, d.removed, d.added)
                    .then(() => {
                      setOverlay((m) => {
                        const n = new Map(m);
                        n.delete(tag.id);
                        return n;
                      });
                      onChanged?.();
                      show({ text: on ? `${tag.name} taken off again.` : `${tag.name} put back.` });
                    })
                    .catch((e) => failed(e, "It was not undone. Try again.")),
              }
            : undefined,
        });
        return;
      }
      const r = await tagCompanies(tag.id, ids, on);
      const done = r.total - r.failed.length;
      // Refused for some of them: those still differ from the rest.
      setOverlay((m) => new Map(m).set(tag.id, r.failed.length ? "some" : on));
      onChanged?.();
      const whole = `${r.total} ${r.total === 1 ? "company" : "companies"}`;
      const part = `${done} of ${r.total} companies`;
      const text = on
        ? r.failed.length
          ? `${tag.name} added to ${part}. ${r.error ?? "The others were refused."}`
          : r.changed.length
            ? `${tag.name} added to ${whole}.`
            : `All ${whole} already have ${tag.name}.`
        : r.failed.length
          ? `${tag.name} removed from ${part}. ${r.error ?? "The others were refused."}`
          : `${tag.name} removed from ${whole}.`;
      show({
        kind: r.failed.length ? "error" : "success",
        text,
        action: r.changed.length
          ? {
              label: "Undo",
              run: () =>
                tagCompanies(tag.id, r.changed, !on)
                  .then(() => {
                    setOverlay((m) => {
                      const n = new Map(m);
                      n.delete(tag.id);
                      return n;
                    });
                    onChanged?.();
                    show({ text: "Undone." });
                  })
                  .catch((e) => failed(e, "It was not undone. Try again.")),
            }
          : undefined,
      });
    } catch (e) {
      failed(e, on ? "The tag was not added. Try again." : "The tag was not removed. Try again.");
    } finally {
      setPending((p) => {
        const n = new Set(p);
        n.delete(tag.id);
        return n;
      });
    }
  };

  const pick = async (o: Option | undefined) => {
    if (!o) return;
    if (o.kind === "tag") {
      if (pending.has(o.tag.id)) return;
      const now = stateOf(o.tag.id);
      await write(o.tag, mode === "remove" ? false : mode === "add" ? true : now !== true);
      return;
    }
    try {
      // createTag hands back the tag of that name when someone already made it.
      const tag = await createTag(o.name);
      setTags((xs) => (xs?.some((t) => t.id === tag.id) ? xs : [...(xs ?? []), tag].sort((a, b) => a.name.localeCompare(b.name))));
      setQuery("");
      setActive(0);
      await write(tag, true);
    } catch (e) {
      failed(e, "The tag was not created. Try again.");
    }
  };

  const onKey = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.nativeEvent.isComposing) return;
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActive((a) => (options.length ? (a + 1) % options.length : 0));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActive((a) => (options.length ? (a - 1 + options.length) % options.length : 0));
    } else if (e.key === "Enter") {
      e.preventDefault();
      void pick(options[active]);
    } else if (e.key === "Escape") {
      // Esc closes this panel only, not the Sheet or Dialog around it.
      e.preventDefault();
      e.stopPropagation();
      close(true);
    } else if (e.key === "Tab") {
      // The panel sits at the end of the page, far from its trigger: Tab goes back to the trigger,
      // and the next Tab carries on from there.
      e.preventDefault();
      close(true);
    }
  };

  const verb = mode === "remove" ? "take it off" : mode === "add" ? "add it" : "add or remove it";
  const optionId = (i: number) => `${id}-opt-${i}`;

  return (
    <>
      <span ref={anchor} className="inline-flex">
        {trigger(toggleOpen)}
      </span>
      {open ? (
        <Portal>
          <div
            ref={panel}
            role="dialog"
            aria-label={label ?? (many ? `Tags for ${ids.length} companies` : "Tags")}
            className={cx(
              "iv-glass-thick fixed z-50 flex flex-col rounded-[20px] p-3",
              "shadow-[0_0_0_0.5px_rgba(15,23,42,0.1),0_1px_0_rgba(255,255,255,0.9)_inset,0_16px_40px_rgba(15,23,42,0.16)]",
              !place && "invisible",
            )}
            style={place ? { left: place.left, width: place.width, top: place.top, bottom: place.bottom, maxHeight: Math.min(place.maxHeight, 420) } : undefined}
          >
            <label htmlFor={`${id}-q`} className="sr-only">
              {mode === "remove" ? "Find a tag to remove" : "Find or add a tag"}
            </label>
            <input
              ref={input}
              id={`${id}-q`}
              role="combobox"
              aria-expanded="true"
              aria-controls={`${id}-list`}
              aria-autocomplete="list"
              aria-activedescendant={options.length ? optionId(active) : undefined}
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setActive(0);
              }}
              onKeyDown={onKey}
              placeholder={mode === "remove" ? "Find a tag" : "Find or add a tag"}
              autoComplete="off"
              spellCheck={false}
              className={cx(controlClass, "h-10 shrink-0 text-[16px]")}
            />
            <ul
              ref={listRef}
              id={`${id}-list`}
              role="listbox"
              aria-label="Tags"
              className="-mx-1 mt-2 min-h-0 flex-1 overflow-y-auto overscroll-contain px-1"
            >
              {options.map((o, i) => {
                const on = o.kind === "tag" ? stateOf(o.tag.id) : false;
                const busy = o.kind === "tag" && pending.has(o.tag.id);
                return (
                  <li
                    key={o.kind === "tag" ? o.tag.id : "create"}
                    id={optionId(i)}
                    data-index={i}
                    role="option"
                    aria-selected={i === active}
                    aria-busy={busy || undefined}
                    // The search box keeps focus: a click picks without moving it.
                    onMouseDown={(e) => e.preventDefault()}
                    onMouseMove={() => setActive(i)}
                    onClick={() => void pick(o)}
                    className={cx(
                      "flex min-h-10 cursor-pointer items-center gap-2.5 rounded-[10px] px-2.5 text-small text-ink pointer-coarse:min-h-11",
                      i === active && "bg-ink/[0.06]",
                      busy && "opacity-60",
                    )}
                  >
                    {o.kind === "create" ? (
                      <>
                        <span aria-hidden className="flex size-5 shrink-0 items-center justify-center rounded-[6px] bg-accent-soft text-accent">
                          <Plus size={14} strokeWidth={2.5} />
                        </span>
                        <span className="min-w-0 truncate">
                          Create <span className="font-semibold">“{o.name}”</span>
                        </span>
                      </>
                    ) : (
                      <>
                        <span
                          aria-hidden
                          className={cx(
                            "flex size-5 shrink-0 items-center justify-center rounded-[6px]",
                            on === true ? "bg-accent text-accent-ink" : on === "some" ? "bg-accent-soft text-accent" : "shadow-[inset_0_0_0_1.5px_rgba(15,23,42,0.25)]",
                          )}
                        >
                          {on === true ? <Check size={14} strokeWidth={3} /> : on === "some" ? <Minus size={14} strokeWidth={3} /> : null}
                        </span>
                        <span className="min-w-0 flex-1 truncate">{o.tag.name}</span>
                        {/* aria-selected marks the highlighted option (the combobox pattern), so whether
                            the tag is on is said in words. */}
                        {on === "some" ? (
                          <span className="shrink-0 text-caption text-ink-2">
                            <span className="sr-only">, on </span>some
                          </span>
                        ) : on === true ? (
                          <span className="sr-only">, on</span>
                        ) : null}
                      </>
                    )}
                  </li>
                );
              })}
            </ul>
            {tags === null && !loadError ? <p className="px-1 py-2 text-small text-ink-2">Loading tags…</p> : null}
            {loadError ? (
              <p role="alert" className="px-1 py-2 text-small text-danger">
                {loadError}
              </p>
            ) : null}
            {tags && !options.length ? (
              <p className="px-1 py-2 text-small text-ink-2">
                {mode === "remove" ? (query.trim() ? "None of their tags matches." : "They have no tags to remove.") : "No tags yet. Type a name to make one."}
              </p>
            ) : null}
            <p className="mt-2 shrink-0 px-1 text-caption text-ink-2 pointer-coarse:hidden">↑ ↓ to move, Enter to {verb}. Saved at once.</p>
          </div>
        </Portal>
      ) : null}
    </>
  );
}
