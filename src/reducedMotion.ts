/** Whether the device asks for no animations. CSS animations stop by themselves, in index.css. */
export const prefersReducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches
