import { useSyncExternalStore } from 'react'

const query = window.matchMedia('(prefers-reduced-motion: reduce)')

/** Whether the device asks for no animations. CSS animations stop by themselves, in index.css. */
export const prefersReducedMotion = () => query.matches

/** The same, and it follows the setting when someone changes it during a visit. */
export const useReducedMotion = () => useSyncExternalStore(subscribe, prefersReducedMotion)

function subscribe(onChange: () => void) {
  query.addEventListener('change', onChange)
  return () => query.removeEventListener('change', onChange)
}
