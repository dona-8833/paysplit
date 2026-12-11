import { useEffect } from "react"

/**
 * Admin pages: "PaySplit Admin · <page>" as the document title, and robots "noindex" while the
 * console is open (vercel.json also sends X-Robots-Tag for /admin).
 */
export function useAdminPageMeta(page: string) {
  useEffect(() => {
    const previousTitle = document.title
    document.title = `PaySplit Admin · ${page}`
    let meta = document.querySelector<HTMLMetaElement>('meta[name="robots"]')
    const created = !meta
    const previousContent = meta?.content
    if (!meta) {
      meta = document.createElement("meta")
      meta.name = "robots"
      document.head.appendChild(meta)
    }
    meta.content = "noindex"
    return () => {
      document.title = previousTitle
      if (created) meta?.remove()
      else if (meta && previousContent !== undefined) meta.content = previousContent
    }
  }, [page])
}
