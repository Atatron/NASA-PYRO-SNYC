import type { Region } from '../api'
import { Records } from '../sensors/Records'
import { Sensors } from '../sensors/Sensors'

export default function Workbench({ view = 'series', regions }: { view?: 'series' | 'records'; regions: Region[] }) { return view === 'records' ? <Records /> : <Sensors regions={regions} /> }
