import { lazy, Suspense, useSyncExternalStore } from 'react'
import { Loading } from './screens/Loading.tsx'
import { Start } from './screens/Start.tsx'

// The game and its map are large, so they load once the card is tapped.
const BarGame = lazy(() => import('./screens/BarGame.tsx'))

export default function App() {
  const screen = useHash()
  return screen === '#bar' ? (
    <Suspense fallback={<Loading />}>
      <BarGame />
    </Suspense>
  ) : (
    <Start />
  )
}

/** The part of the address after the #, which says what screen is open. The phone's Back button works with it. */
function useHash() {
  return useSyncExternalStore(
    (onChange) => {
      window.addEventListener('hashchange', onChange)
      return () => window.removeEventListener('hashchange', onChange)
    },
    () => window.location.hash,
  )
}
