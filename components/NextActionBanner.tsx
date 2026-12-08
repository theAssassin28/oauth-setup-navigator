import { ArrowRight } from "lucide-react";

export function NextActionBanner({ text }: { text: string }) {
  return (
    <section aria-labelledby="next-action" className="rounded-xl border border-accent/30 bg-accent-soft px-5 py-4">
      <h2 id="next-action" className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-accent">
        <ArrowRight className="size-3.5" aria-hidden /> Do this first
      </h2>
      <p className="mt-1.5 text-[15px] leading-relaxed text-fg">{text}</p>
    </section>
  );
}
