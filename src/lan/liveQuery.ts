// แทน useLiveQuery ของ Dexie: ดึงใหม่เมื่อเครื่องกลางแจ้งว่าข้อมูลเปลี่ยน
import { useEffect, useState, useSyncExternalStore } from 'react'
import { getVersion, subscribe } from './client'

export function useLiveQuery<T>(query: () => T | Promise<T>, deps: unknown[] = []): T | undefined {
  const version = useSyncExternalStore(subscribe, getVersion)
  const [value, setValue] = useState<T>()
  useEffect(() => {
    let live = true
    Promise.resolve(query()).then((v) => live && setValue(() => v), (e) => console.warn(e.message))
    return () => { live = false }
  }, [version, ...deps]) // eslint-disable-line react-hooks/exhaustive-deps
  return value
}
