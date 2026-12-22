import type { Region } from '../api'
import { Harmony } from '../harmony/Harmony'

export default function HarmonizationPage({ regions }: { regions: Region[] }) { return <Harmony regions={regions} /> }
