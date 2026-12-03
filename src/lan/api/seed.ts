import { write } from '../client'

export const loadSample = () => write<void>('seed.loadSample')
