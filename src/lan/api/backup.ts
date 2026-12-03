import { read, write } from '../client'

export const exportData = () => write<string>('backup.exportData')
export const importData = (json: string) => write<void>('backup.importData', json)
export const clearAll = () => write<void>('backup.clearAll')
export const needsBackup = (lastBackupAt?: number) => read<boolean>('backup.needsBackup', lastBackupAt ?? null)
