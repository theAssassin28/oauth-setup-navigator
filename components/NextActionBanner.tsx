import { ArrowRight } from "lucide-react";

export function NextActionBanner({ text }: { text: string }) {
  return (
    <section aria-labelledby="next-action" className="border border-border bg-surface px-6 py-5">
      <h2 id="next-action" className="eyebrow flex items-center gap-1.5 text-fg">
        <ArrowRight className="size-3.5" aria-hidden /> Do this first
      </h2>
      <p className="mt-3 max-w-[65ch] font-display text-[20px] leading-snug tracking-[-0.015em] text-fg">{text}</p>
    </section>
  );
}
