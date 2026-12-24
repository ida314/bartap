/** The bar game's layout without its contents, so the screen doesn't flash while it loads. */
export function Loading() {
  return (
    <main aria-busy className="mx-auto flex h-dvh max-w-[560px] flex-col bg-white">
      <div className="h-[98px]" />
      <div className="bg-water flex-1" />
      <div className="h-[196px]" />
    </main>
  )
}
