import { Climate } from '../season/Climate'
import { Season } from '../season/Season'

export default function InsightsPage({ view }: { view: 'tracker' | 'climate' }) { return view === 'climate' ? <Climate /> : <Season /> }
