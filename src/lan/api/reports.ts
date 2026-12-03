import { read } from '../client'
import type { salesReport as Local } from '../../services/reports.ts'
import type { Period, Range } from '../../lib/date'

export const salesReport = (period: Period, range: Range) => read<Awaited<ReturnType<typeof Local>>>('reports.salesReport', period, range)
