import { cx } from "./cx";
import { TONES } from "./tone";

/**
 * The InterVous mark: two circles, you and the company, with the space you share filled in.
 * Teal by default (the accent); pass className="text-…" to recolour. With `families`, each part
 * takes the colour of what it stands for (./tone.ts): you in tertiary orange (what you send), the
 * company in secondary indigo (what comes back), the shared space in primary teal (how it turns
 * out). Decorative: the wordmark or an aria-label next to it carries the name.
 */
export function BrandMark({
  size = 32,
  className,
  strokeWidth = 7,
  families = false,
}: {
  size?: number;
  className?: string;
  strokeWidth?: number;
  /** Colour the two circles and the shared space by family instead of one colour. */
  families?: boolean;
}) {
  const you = families ? TONES.tertiary.css.text : "currentColor";
  const them = families ? TONES.secondary.css.text : "currentColor";
  const shared = families ? TONES.primary.css.text : "currentColor";
  return (
    <svg
      aria-hidden
      viewBox="0 0 100 100"
      width={size}
      height={size}
      className={cx("shrink-0 text-accent", className)}
      fill="none"
    >
      <circle cx="38" cy="50" r="26" style={{ stroke: you }} strokeWidth={strokeWidth} />
      <circle cx="62" cy="50" r="26" style={{ stroke: them }} strokeWidth={strokeWidth} />
      <path d="M50 26.93 A26 26 0 0 1 50 73.07 A26 26 0 0 1 50 26.93 Z" style={{ fill: shared }} />
    </svg>
  );
}
