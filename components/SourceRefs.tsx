import type { OAuthGuide } from "@/lib/types";

/** Inline [s1] [s2] links that jump to the source in the verification drawer. */
export function SourceRefs({ ids, sources }: { ids?: string[]; sources: OAuthGuide["sources"] }) {
  if (!ids?.length) return null;
  return (
    <span className="inline-flex flex-wrap gap-1">
      {ids.map((id) => {
        const s = sources.find((x) => x.id === id);
        return (
          <a
            key={id}
            href={s ? s.url : `#source-${id}`}
            target={s ? "_blank" : undefined}
            rel="noreferrer"
            title={s ? `${s.label}: ${s.url}` : id}
            className="rounded border border-border px-1 font-mono text-[10px] leading-4 text-subtle hover:border-accent hover:text-accent"
          >
            {id}
          </a>
        );
      })}
    </span>
  );
}
