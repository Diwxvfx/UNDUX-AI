export const MODES = [
  {
    key: "basic",
    label: "Basic",
    hint: "Fast and concise",
    detail:
      "Each selected model takes a fast turn in order: the first drafts an answer, then every next model checks it and fixes what is needed.",
  },
  {
    key: "medium",
    label: "Medium",
    hint: "Detailed reasoning",
    detail:
      "Every selected model takes a full turn checking and improving the previous draft, with fuller reasoning and detail.",
  },
  {
    key: "extreme",
    label: "Extreme",
    hint: "Deep review pass",
    detail:
      "Each relay step gets a deep review pass: every selected model verifies reasoning, edge cases and trade-offs before passing the draft on.",
  },
];

export const DEFAULT_MODE = "medium";

export function modeLabel(key) {
  return MODES.find((mode) => mode.key === key)?.label || "Medium";
}

export function modeDetail(key) {
  return MODES.find((mode) => mode.key === key) || MODES[1];
}
