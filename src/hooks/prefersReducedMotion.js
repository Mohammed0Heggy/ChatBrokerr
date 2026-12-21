// True when the person has asked their system for less movement. Read at the
// moment of the action, not cached, so a change takes effect without a reload.
const prefersReducedMotion = () =>
  typeof window !== "undefined" &&
  typeof window.matchMedia === "function" &&
  window.matchMedia("(prefers-reduced-motion: reduce)").matches;

export default prefersReducedMotion;
