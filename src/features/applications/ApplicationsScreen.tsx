"use client";
// /applications: every application, one row each, grouped by where it stands: Interviews, Waiting for
// a result (interviewed, their answer pending), Waiting for a reply, Not sent yet, Closed. Tiles on
// top filter the list (with counts, logos and one headline each) and a search box narrows it. The
// filter and the search live in the URL (?show=result&q=apple), so Home's tiles link straight to one.
import { Inbox, Plus, Search, SearchX, Send, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { STATUS_GROUPS, groupHints } from "../../../lib/core";
import {
  Button,
  Callout,
  ConfirmDialog,
  EmptyState,
  IconButton,
  Skeleton,
  SkeletonRow,
  controlClass,
  cx,
  openNewApplication,
  useToast,
} from "@/ui";
import { deleteApplication } from "../../../lib/data";
import { copyText, followUpLine } from "@/features/today/actions";
import { ApplicationList } from "./ApplicationList";
import type { RowHandlers } from "./AppRow";
import { GroupTiles } from "./GroupTiles";
import { GROUP_LOOK } from "./look";
import { closedView, deleteWarning, isDisposable, leftoverText, matchesQuery, showCounts, toGroups, type AppItem, type Show } from "./model";
import { SentDialog, UpdateDialog, type DialogTarget } from "./UpdateDialog";
import { useUpdates } from "./updates";
import { useApplicationItems } from "./useApplicationItems";
import { useListState } from "./useListState";
import { useUndoableDelete } from "./useUndoableDelete";

/** The search box: instant locally, written to ?q= after a short pause. */
function useSearch(urlQ: string, update: (patch: { q: string }) => void) {
  const [q, setQ] = useState(urlQ);
  const pushed = useRef(urlQ);

  // The URL changed from outside (back button, a link): follow it.
  useEffect(() => {
    if (urlQ !== pushed.current) {
      pushed.current = urlQ;
      setQ(urlQ);
    }
  }, [urlQ]);

  useEffect(() => {
    if (q.trim() === pushed.current) return;
    const t = setTimeout(() => {
      pushed.current = q.trim();
      update({ q: q.trim() });
    }, 250);
    return () => clearTimeout(t);
  }, [q, update]);

  return [q, setQ] as const;
}

const toTarget = (it: AppItem): DialogTarget => ({
  id: it.id,
  company: it.company,
  role: it.role,
  phase: it.phase,
  logoUrl: it.logoUrl,
  awaitedInterviewOn: it.awaiting ? it.d.lastInterviewOn : null,
});

/**
 * Where the keyboard goes when a row leaves: the next row of its own list, else the previous one. A
 * closed row alone on its page goes to the row before it in the closed list, which the page then shows.
 * Only then another list, and with nothing left, the search box.
 */
function neighbourOf(id: number, closedRows: AppItem[]): number | "search" {
  const at = (links: HTMLElement[]) => {
    const i = links.findIndex((l) => l.dataset.itemLink === String(id));
    return i < 0 ? null : (links[i + 1] ?? links[i - 1] ?? null);
  };
  const list = document.querySelector(`[data-item-id="${id}"]`)?.closest("ul");
  const own = list ? at([...list.querySelectorAll<HTMLElement>("[data-item-link]")]) : null;
  if (own) return Number(own.dataset.itemLink);
  const j = closedRows.findIndex((it) => it.id === id);
  const closedNext = j < 0 ? null : (closedRows[j - 1] ?? closedRows[j + 1] ?? null);
  if (closedNext) return closedNext.id;
  const any = at([...document.querySelectorAll<HTMLElement>("[data-item-link]")]);
  return any ? Number(any.dataset.itemLink) : "search";
}

function focusRow(want: number | "search") {
  const el = want === "search" ? document.getElementById("applications-search") : document.querySelector<HTMLElement>(`[data-item-link="${want}"]`);
  el?.focus();
}

/**
 * Runs once the open dialog has really left the page, however long that takes. It hands focus back as
 * it unmounts, in an effect just after the node goes, so this waits a moment longer to have the last word.
 */
function afterDialogGone(run: () => void) {
  const watch = new MutationObserver(() => {
    if (document.querySelector("[role=dialog]")) return;
    watch.disconnect();
    setTimeout(run, 50);
  });
  watch.observe(document.body, { childList: true, subtree: true });
}

/** Runs once the row's button has left its old place (the row moved to another group, or went). */
function afterRowGone(id: number, run: () => void) {
  const gone = () => !document.querySelector(`[data-item-id="${id}"] [aria-label^="Close as no reply"]`);
  if (gone()) return run();
  const watch = new MutationObserver(() => {
    if (!gone()) return;
    watch.disconnect();
    run();
  });
  watch.observe(document.body, { childList: true, subtree: true });
  setTimeout(() => watch.disconnect(), 5000);
}

/** Focus moves only for the keyboard: a mouse or a finger has no position to lose. */
const usingKeyboard = () => !!document.activeElement?.matches(":focus-visible");

/**
 * The icon of "Nothing here.": a search that found nothing, or the empty group in its own colour
 * family (an empty Closed list is good news, so teal rather than grey).
 */
function emptyLook(show: Show, searching: boolean) {
  if (searching) return { icon: SearchX, tone: "primary" as const };
  if (show === "all") return { icon: Inbox, tone: "primary" as const };
  const look = GROUP_LOOK[show];
  return { icon: look.icon, tone: look.tone ?? "primary" };
}

export function ApplicationsScreen() {
  const { items: allItems, today, settings, loading, error, refetch } = useApplicationItems();
  const toast = useToast();
  const updates = useUpdates();
  const { hidden, remove, tooSoon } = useUndoableDelete();
  // Rows waiting out their Undo window are already gone as far as this page is concerned.
  const items = useMemo(() => allItems?.filter((it) => !hidden.has(it.id)), [allItems, hidden]);
  const [state, update] = useListState();
  const [q, setQ] = useSearch(state.q, update);
  const [sentFor, setSentFor] = useState<DialogTarget | null>(null);
  const [updateFor, setUpdateFor] = useState<{ target: DialogTarget; title?: string } | null>(null);
  const [deleteFor, setDeleteFor] = useState<AppItem | null>(null);
  const [deleting, setDeleting] = useState(false);
  const focusAfterDialog = useRef<number | "search" | null>(null);
  const focusNext = useRef<number | "search" | null>(null);

  useEffect(() => {
    const want = focusNext.current;
    if (want === null) return;
    focusNext.current = null;
    focusRow(want);
  });

  const searched = useMemo(() => (items ? items.filter((it) => matchesQuery(it, q)) : []), [items, q]);
  const counts = useMemo(() => showCounts(searched), [searched]);
  const shown = useMemo(() => (state.show === "all" ? searched : searched.filter((it) => it.group === state.show)), [searched, state.show]);
  const groups = useMemo(() => toGroups(shown), [shown]);
  // A search typed but not yet in the URL already starts again from the first page.
  const closedPage = q.trim() === state.q ? state.page : 1;
  const closedRows = useMemo(
    () => closedView(groups.find((g) => g.id === "closed")?.items ?? [], state.why, closedPage).filtered,
    [groups, state.why, closedPage],
  );

  // One headline per tile (the next interview, the longest wait for a result...), over the rows the search keeps.
  const hints = useMemo(() => (today ? groupHints(searched.map((it) => it.d), settings, today) : null), [searched, settings, today]);

  const handlers: RowHandlers = {
    onMarkSent: (it) => setSentFor(toTarget(it)),
    onUpdate: (it) => setUpdateFor({ target: toTarget(it), title: it.group === "result" ? `How did the ${it.company} interview go?` : undefined }),
    onFollowUp: (it) => {
      if (!today) return;
      const line = followUpLine({ contactName: null, role: it.role, appliedOn: it.d.appliedOn, today });
      void copyText(line).then((ok) =>
        toast.show({
          kind: ok ? "success" : "info",
          text: ok ? `Copied. Paste it into an email to your contact: “${line}”` : `Copy this line into an email: “${line}”`,
          duration: 12000,
          action: {
            label: "I sent it",
            run: () =>
              void updates.followedUp(toTarget(it), today).catch((e) => toast.show({ kind: "error", text: `Not saved: ${e instanceof Error ? e.message : "try again."}` })),
          },
        }),
      );
    },
    onNoReply: (it) => {
      if (!today) return;
      // The row moves to Closed and its button goes: the keyboard moves on to a neighbour, as on delete.
      const focus = usingKeyboard() ? neighbourOf(it.id, closedRows) : null;
      void updates
        .markNoReply([toTarget(it)], today)
        .then(() => {
          if (focus !== null) afterRowGone(it.id, () => focusRow(focus));
        })
        .catch((e) => toast.show({ kind: "error", text: `Not saved: ${e instanceof Error ? e.message : "try again."}` }));
    },
    onDelete: (it) => {
      if (tooSoon()) return;
      const byKeyboard = usingKeyboard();
      const focus = byKeyboard ? neighbourOf(it.id, closedRows) : null;
      if (!isDisposable(it)) {
        focusAfterDialog.current = focus;
        setDeleteFor(it);
        return;
      }
      focusNext.current = focus;
      remove(it.id, it.company, {
        byKeyboard,
        onUndo: (ids) => {
          if (usingKeyboard()) focusNext.current = ids[ids.length - 1];
        },
      });
    },
  };

  const confirmDelete = async () => {
    if (!deleteFor) return;
    setDeleting(true);
    try {
      const leftover = leftoverText(await deleteApplication(deleteFor.id));
      toast.show(leftover ? { kind: "error", text: leftover } : { text: "Application deleted." });
      // The row's button is gone, so the dialog hands focus to whatever it saw before: an older
      // control, where the next Enter or keystroke would land. Settle it once the dialog has gone.
      const want = focusAfterDialog.current;
      afterDialogGone(() => {
        if (want === null) (document.activeElement as HTMLElement | null)?.blur();
        else focusRow(want);
      });
    } catch (e) {
      toast.show({ kind: "error", text: e instanceof Error ? e.message : "It was not deleted. Try again." });
    } finally {
      setDeleting(false);
      setDeleteFor(null);
    }
  };

  const onSearchKey = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Escape") {
      e.preventDefault();
      if (q) setQ("");
      else e.currentTarget.blur();
    }
  };

  const showLabel = STATUS_GROUPS.find((g) => g.id === state.show)?.label.toLowerCase();
  const empty = emptyLook(state.show, !!q.trim());

  return (
    <div className="iv-page pb-10">
      <div className="mx-auto w-full max-w-[1240px]">
        {/* "Add a job" lives in the top bar on every page; no second copy here. */}
        <header className="flex flex-col gap-4 pt-8 pb-6 sm:flex-row sm:items-end sm:justify-between sm:pt-10">
          <div className="min-w-0">
            <h1 className="text-h1-sm text-ink sm:text-h1">Applications</h1>
            <p className="sr-only">{items ? `${items.length} applications.` : ""}</p>
          </div>
          <div className="relative w-full sm:max-w-xs">
            <label htmlFor="applications-search" className="sr-only">
              Search applications
            </label>
            <Search aria-hidden size={18} strokeWidth={2} className="pointer-events-none absolute top-1/2 left-4 -translate-y-1/2 text-ink-3" />
            <input
              id="applications-search"
              data-page-search
              type="search"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              onKeyDown={onSearchKey}
              placeholder="Search company or role"
              autoComplete="off"
              spellCheck={false}
              className={cx(controlClass, "h-11 rounded-full pr-11 pl-11 [&::-webkit-search-cancel-button]:hidden")}
            />
            {q ? (
              <span className="absolute top-1/2 right-1.5 -translate-y-1/2">
                <IconButton size="sm" label="Clear search" icon={X} onClick={() => setQ("")} />
              </span>
            ) : null}
          </div>
        </header>

        {items && today && hints ? (
          <GroupTiles
            groups={STATUS_GROUPS}
            counts={counts}
            hints={hints}
            items={searched}
            today={today}
            value={state.show}
            onChange={(show) => update({ show })}
          />
        ) : (
          <div aria-hidden className="grid grid-cols-3 gap-2.5 sm:gap-3 lg:grid-cols-6">
            {Array.from({ length: 6 }, (_, i) => (
              <Skeleton key={i} className="h-[92px] rounded-[20px] sm:h-[132px]" />
            ))}
          </div>
        )}

        <div className="mt-8">
          {error && !items ? (
            <Callout
              tone="danger"
              title="Your applications could not load"
              action={
                <Button size="sm" onClick={() => void refetch()}>
                  Try again
                </Button>
              }
            >
              {error.message}
            </Callout>
          ) : loading || !items || !today ? (
            <div aria-busy="true" aria-label="Loading applications" className="flex flex-col gap-2">
              {Array.from({ length: 6 }, (_, i) => (
                <SkeletonRow key={i} />
              ))}
            </div>
          ) : items.length === 0 ? (
            <EmptyState
              icon={Send}
              tone="tertiary"
              title="No applications yet."
              body="Paste the link of a job you want to apply to. InterVous keeps the CV you send and tracks the reply."
              action={
                <Button variant="primary" icon={Plus} onClick={openNewApplication}>
                  Add a job
                </Button>
              }
            />
          ) : shown.length === 0 ? (
            <EmptyState
              icon={empty.icon}
              tone={empty.tone}
              title="Nothing here."
              body={
                q.trim()
                  ? `No application matches “${q.trim()}”${showLabel ? ` in ${showLabel}` : ""}.`
                  : `No application is in ${showLabel ?? "this list"} right now.`
              }
              action={
                <Button
                  onClick={() => {
                    setQ("");
                    update({ q: "", show: "all", why: "" });
                  }}
                >
                  Show all applications
                </Button>
              }
            />
          ) : (
            <ApplicationList
              groups={groups}
              grouped={state.show === "all"}
              h={handlers}
              closed={{ why: state.why, page: closedPage, onChange: update }}
              settings={settings}
            />
          )}
        </div>
      </div>

      {today ? (
        <>
          <SentDialog target={sentFor} today={today} onClose={() => setSentFor(null)} />
          <UpdateDialog target={updateFor?.target ?? null} title={updateFor?.title} today={today} onClose={() => setUpdateFor(null)} />
        </>
      ) : null}
      <ConfirmDialog
        open={!!deleteFor}
        onClose={() => setDeleteFor(null)}
        title="Delete this application?"
        body={deleteFor ? deleteWarning(deleteFor) : null}
        loading={deleting}
        onConfirm={confirmDelete}
      />
    </div>
  );
}
