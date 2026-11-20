"use client";

import { ChevronDown, Link2Off } from "lucide-react";
import { useEffect, useId, useMemo, useState } from "react";
import type { Application } from "../../../../../lib/data";
import { Button, CompanyMark, TONES, cx } from "@/ui";
import { knownCompanyNames, onCompaniesChanged } from "../_lib/companies";
import { CompanyPicker } from "./CompanyPicker";

/** Logos in the strip's stack before "+n". */
const STACKED = 3;

/**
 * Applications with no company_id whose company name has no record either: they show under no
 * company. One quiet line says how many (with their initials stacked), so it never pushes the list
 * down; "Link" opens the list, where each one is linked to a company (or a new one).
 */
export function UnlinkedApps({ apps }: { apps: Application[] | undefined }) {
  const listId = useId();
  const [known, setKnown] = useState<Set<string> | null>(null);
  const [open, setOpen] = useState(false);
  const [linking, setLinking] = useState<Application | null>(null);
  const [version, setVersion] = useState(0);

  const candidates = useMemo(() => (apps ?? []).filter((a) => !a.company_id), [apps]);
  const names = useMemo(() => [...new Set(candidates.map((a) => String(a.company_name ?? "")))].sort(), [candidates]);

  useEffect(() => onCompaniesChanged(() => setVersion((v) => v + 1)), []);
  useEffect(() => {
    let live = true;
    knownCompanyNames(names)
      .then((s) => live && setKnown(s))
      .catch(() => live && setKnown(null));
    return () => {
      live = false;
    };
  }, [names, version]);

  const unlinked = known ? candidates.filter((a) => !known.has(String(a.company_name ?? "").trim().toLowerCase())) : [];
  if (!unlinked.length) return null;
  const n = unlinked.length;
  const faces = [...new Set(unlinked.map((a) => a.company_name || "?"))];

  return (
    <section aria-label="Applications without a company" className="iv-glass rounded-lg px-3 py-2 sm:px-4">
      <div className="flex min-h-11 items-center gap-3">
        {/* Applications are what you send: their chip is in the tertiary colour. */}
        <span aria-hidden className={cx("flex size-8 shrink-0 items-center justify-center rounded-[10px]", TONES.tertiary.chip)}>
          <Link2Off size={16} strokeWidth={2.25} />
        </span>
        <p className="min-w-0 flex-1 truncate text-small text-ink">
          <span className="iv-num font-semibold">{n}</span> {n === 1 ? "application" : "applications"} not linked
          <span className="text-ink-2 max-md:hidden"> to a company</span>
        </p>
        <span aria-hidden className="flex shrink-0 items-center max-sm:hidden">
          {faces.slice(0, STACKED).map((name, i) => (
            <CompanyMark key={name} name={name} size={26} className={cx("ring-2 ring-white/90", i > 0 && "-ml-2")} />
          ))}
          {faces.length > STACKED ? <span className="iv-num ml-1.5 text-caption text-ink-2">+{faces.length - STACKED}</span> : null}
        </span>
        <Button
          size="sm"
          variant="quiet"
          aria-expanded={open}
          aria-controls={listId}
          onClick={() => setOpen((o) => !o)}
          className="shrink-0 text-tertiary hover:text-tertiary"
        >
          <span className="inline-flex items-center gap-1">
            {open ? "Hide" : "Link"}
            <ChevronDown aria-hidden size={16} className={cx("-mr-1 transition-transform duration-150", open ? "rotate-180" : "-rotate-90")} />
          </span>
        </Button>
      </div>
      <div id={listId} hidden={!open}>
        {open ? (
          <ul className="mt-2 mb-1 flex flex-col divide-y divide-ink/[0.06] rounded-[16px] bg-white/70">
            {unlinked.map((a) => (
              <li key={a.id} className="flex min-h-16 items-center gap-3 px-3 py-2">
                <CompanyMark name={a.company_name || "?"} size={36} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-body font-medium text-ink">{a.company_name || "No company name"}</span>
                  <span className="block truncate text-small text-ink-2">{a.role}</span>
                </span>
                <Button size="sm" variant="primary" onClick={() => setLinking(a)} aria-label={`Link ${a.company_name || "this application"} to a company`}>
                  Link
                </Button>
              </li>
            ))}
          </ul>
        ) : null}
      </div>
      <CompanyPicker
        open={!!linking}
        onClose={() => setLinking(null)}
        job={
          linking
            ? { id: Number(linking.id), company_name: linking.company_name, role: linking.role, company_id: linking.company_id }
            : { id: 0, company_name: "", role: null, company_id: null }
        }
        onLinked={() => setVersion((v) => v + 1)}
      />
    </section>
  );
}
