import { useCallback, useEffect, useState } from 'react'
import { itemHash, itemIdFromHash, type AtlasItemType } from './navigation'
import { replaceHash } from './routes'

// A page's selected item, kept in the hash: "#/docs/<id>". Opening an item
// from elsewhere (search, backlinks, calendar) is just a hash change, and a
// selection made on the page updates the address without a history entry.
export function useAtlasItemSelection(type: AtlasItemType) {
  const [selectedId, setSelectedId] = useState<string | null>(() => itemIdFromHash(type))
  useEffect(() => {
    const onHash = () => {
      const id = itemIdFromHash(type)
      if (id) setSelectedId(id)
    }
    onHash()
    window.addEventListener('hashchange', onHash)
    return () => window.removeEventListener('hashchange', onHash)
  }, [type])
  const select = useCallback(
    (id: string | null) => {
      setSelectedId(id)
      replaceHash(itemHash(type, id))
    },
    [type]
  )
  return [selectedId, select] as const
}
