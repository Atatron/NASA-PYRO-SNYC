import type { Region } from '../api'
import { Files } from '../files/Files'
import { Methods } from '../methods/Methods'

export default function MethodsPage({ view, regions }: { view: 'method' | 'files'; regions: Region[] }) { return view === 'files' ? <Files regions={regions} /> : <Methods /> }
