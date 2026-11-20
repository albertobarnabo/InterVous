// The three colour families, and what each one means everywhere in the app:
//   primary   (teal)    what to do and how it turns out: main actions, links, focus, offers
//   secondary (indigo)  what companies send back: replies, interviews, contacts, "Coming up"
//   tertiary  (orange)  what you send: applications sent, CVs, drafts to send, the weekly goal
// Each family has a text colour (and solid fill under white text), a soft tint, and a vivid shade
// for chart marks and dots only (never text: it is below 4.5:1). Status pills keep their own colours
// (phase.ts). Colour carries meaning, so it goes on icons, dots, chips, marks and the odd button;
// large areas stay glass.
export type Tone = "primary" | "secondary" | "tertiary";

export const TONES: Record<
  Tone,
  {
    /** Text in the family colour (passes 4.5:1 on page, glass and its tint). */
    text: string;
    /** The soft tint as a background. */
    soft: string;
    /** An icon chip: tint with the colour on it. */
    chip: string;
    /** Solid fill with white text on it. */
    solid: string;
    /** Vivid fill for marks (bars, dots, rings): never under text. */
    mark: string;
    /** Focus or selection ring. */
    ring: string;
    /** CSS colour values, for SVG strokes, gradients and inline styles. */
    css: { text: string; soft: string; mark: string };
  }
> = {
  primary: {
    text: "text-accent",
    soft: "bg-accent-soft",
    chip: "bg-accent-soft text-accent",
    solid: "bg-accent text-accent-ink",
    mark: "bg-accent-vivid",
    ring: "ring-accent",
    css: { text: "var(--accent)", soft: "var(--accent-soft)", mark: "var(--accent-vivid)" },
  },
  secondary: {
    text: "text-secondary",
    soft: "bg-secondary-soft",
    chip: "bg-secondary-soft text-secondary",
    solid: "bg-secondary text-secondary-ink",
    mark: "bg-secondary-vivid",
    ring: "ring-secondary",
    css: { text: "var(--secondary)", soft: "var(--secondary-soft)", mark: "var(--secondary-vivid)" },
  },
  tertiary: {
    text: "text-tertiary",
    soft: "bg-tertiary-soft",
    chip: "bg-tertiary-soft text-tertiary",
    solid: "bg-tertiary text-tertiary-ink",
    mark: "bg-tertiary-vivid",
    ring: "ring-tertiary",
    css: { text: "var(--tertiary)", soft: "var(--tertiary-soft)", mark: "var(--tertiary-vivid)" },
  },
};

/** The brand gradient, teal → indigo → orange, for a word or a mark (text-safe stops). */
export const BRAND_GRADIENT = "linear-gradient(100deg, var(--accent), var(--secondary) 55%, var(--tertiary))";
