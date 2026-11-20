"use client";
// Every tag in one list, with how many companies carry it, to rename (Enter saves, Esc puts the old
// name back) or delete. Tags are one table shared by every account, so the count is everyone's and a
// new name or a delete reaches everyone: the dialog and the delete confirmation say so.
import { Check, Search, Tags, Trash2 } from "lucide-react";
import { useEffect, useState } from "react";
import { Button, ConfirmDialog, Dialog, IconButton, Skeleton, TONES, controlClass, cx, useToast } from "@/ui";
import { deleteTag, listTagsWithCounts, onCompaniesChanged, renameTag, type CompanyTagWithCount } from "../_lib/companies";

/** With more tags than this, a search box narrows the list. */
const SEARCH_FROM = 8;

const companies = (n: number) => `${n} ${n === 1 ? "company" : "companies"}`;

export function TagManager({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [tags, setTags] = useState<CompanyTagWithCount[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [version, setVersion] = useState(0);

  useEffect(() => onCompaniesChanged(() => setVersion((v) => v + 1)), []);
  useEffect(() => {
    if (open) setQuery("");
  }, [open]);
  useEffect(() => {
    if (!open) return;
    let live = true;
    setError(null);
    listTagsWithCounts()
      .then((t) => live && setTags(t))
      .catch((e) => live && setError(e instanceof Error ? e.message : "The tags did not load."));
    return () => {
      live = false;
    };
  }, [open, version]);

  const q = query.trim().toLowerCase();
  const shown = (tags ?? []).filter((t) => !q || t.name.toLowerCase().includes(q));

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Tags"
      description="Tags are shared by everyone who uses InterVous: a new name or a delete changes them for everyone."
      footer={
        <Button variant="primary" onClick={onClose}>
          Done
        </Button>
      }
    >
      {error ? (
        <div className="flex flex-wrap items-center justify-between gap-3 py-2">
          <p role="alert" className="text-small text-danger">
            {error}
          </p>
          <Button size="sm" onClick={() => setVersion((v) => v + 1)}>
            Try again
          </Button>
        </div>
      ) : tags === null ? (
        <div aria-busy="true" aria-label="Loading tags" className="flex flex-col gap-2">
          <Skeleton className="h-11 rounded-[12px]" />
          <Skeleton className="h-11 rounded-[12px]" />
          <Skeleton className="h-11 rounded-[12px]" />
        </div>
      ) : tags.length === 0 ? (
        <div className="flex flex-col items-center gap-2 py-6 text-center">
          <span aria-hidden className={cx("flex size-11 items-center justify-center rounded-full", TONES.primary.chip)}>
            <Tags size={20} strokeWidth={2} />
          </span>
          <p className="text-body font-medium text-ink">No tags yet.</p>
          <p className="max-w-sm text-small text-ink-2">Make one with a company&apos;s + Tag, or with Find or add a tag in the filters.</p>
        </div>
      ) : (
        <>
          {tags.length > SEARCH_FROM ? (
            <div className="relative mb-3">
              <label htmlFor="tag-manager-search" className="sr-only">
                Find a tag
              </label>
              <Search aria-hidden size={16} className="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-ink-3" />
              <input
                id="tag-manager-search"
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={(e) => {
                  // Esc empties the box first; only an empty box lets Esc close the dialog.
                  if (e.key === "Escape" && query) {
                    e.preventDefault();
                    e.stopPropagation();
                    setQuery("");
                  }
                }}
                placeholder="Find a tag"
                autoComplete="off"
                className={cx(controlClass, "h-11 pl-10 text-[16px]")}
              />
            </div>
          ) : null}
          {shown.length ? (
            <ul className="flex flex-col gap-1.5">
              {shown.map((t) => (
                <TagRow key={t.id} tag={t} onChanged={() => setVersion((v) => v + 1)} />
              ))}
            </ul>
          ) : (
            <p className="py-2 text-small text-ink-2">No tag matches “{query.trim()}”.</p>
          )}
        </>
      )}
    </Dialog>
  );
}

/** One tag: its name as a field (rename in place), how many companies have it, and delete. */
export function TagRow({ tag, onChanged }: { tag: CompanyTagWithCount; onChanged: () => void }) {
  const { show } = useToast();
  const [draft, setDraft] = useState(tag.name);
  const [busy, setBusy] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const changed = !!draft.trim() && draft.trim() !== tag.name;

  // A rename elsewhere (or this one, saved) shows up here when the list reloads.
  useEffect(() => setDraft(tag.name), [tag.name]);

  const rename = async () => {
    if (!changed || busy) return;
    const name = draft.trim();
    setBusy(true);
    try {
      await renameTag(tag.id, name);
      show({ text: `Renamed to ${name}, for everyone.` });
      onChanged();
    } catch (e) {
      show({ kind: "error", text: e instanceof Error ? e.message : "The tag was not renamed." });
    } finally {
      setBusy(false);
    }
  };

  return (
    <li className="flex items-center gap-1.5">
      <label htmlFor={`tag-${tag.id}`} className="sr-only">
        Name of tag {tag.name}
      </label>
      <input
        id={`tag-${tag.id}`}
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onKeyDown={(e) => {
          if (e.nativeEvent.isComposing) return;
          if (e.key === "Enter") {
            e.preventDefault();
            void rename();
          } else if (e.key === "Escape" && draft !== tag.name) {
            // Esc puts the old name back; a second Esc closes the dialog.
            e.preventDefault();
            e.stopPropagation();
            setDraft(tag.name);
          }
        }}
        disabled={busy}
        aria-describedby={`tag-${tag.id}-count`}
        className={cx(controlClass, "h-11 min-w-0 flex-1 text-[16px]")}
      />
      <span id={`tag-${tag.id}-count`} className="iv-num w-[7.5rem] shrink-0 text-right text-small text-ink-2 max-sm:w-auto">
        {companies(tag.count)}
      </span>
      <IconButton label={`Save the new name of ${tag.name}`} icon={Check} disabled={!changed || busy} onClick={() => void rename()} className={cx(changed && "text-accent")} />
      <IconButton label={`Delete tag ${tag.name}`} icon={Trash2} disabled={busy} onClick={() => setConfirming(true)} className="text-ink-2 hover:text-danger" />
      <ConfirmDialog
        open={confirming}
        onClose={() => setConfirming(false)}
        title={`Delete the tag “${tag.name}”?`}
        body={
          tag.count
            ? `Removes it from ${companies(tag.count)}, for everyone. The companies stay. This cannot be undone.`
            : "No company has it. It is deleted for everyone. This cannot be undone."
        }
        confirmLabel="Delete tag"
        loading={busy}
        onConfirm={async () => {
          setBusy(true);
          try {
            await deleteTag(tag.id);
            show({ text: `Tag ${tag.name} deleted, for everyone.` });
            setConfirming(false);
            onChanged();
          } catch (e) {
            show({ kind: "error", text: e instanceof Error ? e.message : "The tag was not deleted." });
          } finally {
            setBusy(false);
          }
        }}
      />
    </li>
  );
}
