import {
  Collapsible,
  CollapsiblePanel,
  CollapsibleTrigger,
} from "@ui-sdk/react/collapsible";
import { Check, ChevronDown, Sparkles } from "lucide-react";
import type { ReactNode } from "react";

export function Shimmer({ children }: { children: string }) {
  return <span className="ai-shimmer atelier-sm font-medium">{children}</span>;
}

export function DecisionTrace({
  title,
  meta,
  children,
  defaultOpen = false,
}: {
  title: string;
  meta?: string;
  children: ReactNode;
  defaultOpen?: boolean;
}) {
  return (
    <Collapsible
      defaultOpen={defaultOpen}
      className="border-t border-[var(--border)] pt-3"
    >
      <CollapsibleTrigger className="group flex w-full cursor-pointer items-center justify-between gap-2 bg-transparent py-1 text-left text-[var(--ink-muted)] hover:text-[var(--ink)]">
        <span className="inline-flex items-center gap-2 atelier-sm font-medium">
          <Sparkles className="size-3.5 text-[var(--accent)]" aria-hidden="true" />
          <span>{title}</span>
        </span>
        <span className="inline-flex items-center gap-2 atelier-sm tabular-nums">
          {meta ? <span>{meta}</span> : null}
          <ChevronDown
            className="size-4 transition-transform duration-200 group-aria-expanded:rotate-180"
            aria-hidden="true"
          />
        </span>
      </CollapsibleTrigger>
      <CollapsiblePanel className="pt-2.5 outline-none">
        {children}
      </CollapsiblePanel>
    </Collapsible>
  );
}

export function GateMeterRow({
  label,
  probability,
  active,
  onClick,
}: {
  label: string;
  probability: number;
  active?: boolean;
  onClick?: () => void;
}) {
  const passed = probability >= 0.72;
  const pct = Math.round(Math.max(0, Math.min(1, probability)) * 100);
  return (
    <button
      type="button"
      onClick={onClick}
      className="group flex w-full cursor-pointer items-center gap-3 rounded-xl border border-transparent bg-transparent px-2.5 py-2 text-left transition-colors duration-150 hover:border-[var(--border)] hover:bg-[var(--bg-canvas)]"
      style={
        active
          ? {
              borderColor: "var(--accent)",
              backgroundColor: "var(--accent-soft)",
            }
          : undefined
      }
    >
      <span
        className="flex size-5 shrink-0 items-center justify-center rounded-full"
        style={{
          backgroundColor: passed ? "var(--pass)" : "var(--surface-subtle)",
          color: passed ? "#ffffff" : "var(--ink-muted)",
        }}
      >
        {passed ? (
          <Check className="size-3" strokeWidth={2.5} aria-hidden="true" />
        ) : (
          <span className="size-1.5 rounded-full bg-current" />
        )}
      </span>
      <span className="min-w-0 flex-1 truncate atelier-sm font-medium text-[var(--ink)]">
        {label}
      </span>
      <span className="h-1.5 w-16 overflow-hidden rounded-full bg-[var(--surface-subtle)]">
        <span
          className="block h-full rounded-full transition-[width] duration-300"
          style={{
            width: `${Math.max(6, pct)}%`,
            backgroundColor: passed ? "var(--pass)" : "var(--accent)",
          }}
        />
      </span>
      <span className="w-9 text-right atelier-sm tabular-nums text-[var(--ink-muted)]">
        {pct}%
      </span>
    </button>
  );
}

export function SuggestionAction({
  label,
  onClick,
}: {
  label: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="cursor-pointer rounded-full border border-[var(--border)] bg-[var(--surface)] px-3.5 py-1.5 atelier-sm font-medium text-[var(--ink)] transition-[border-color,background-color,transform] duration-150 hover:border-[var(--ink)] hover:bg-[var(--surface-subtle)] active:scale-[0.98]"
    >
      {label}
    </button>
  );
}
