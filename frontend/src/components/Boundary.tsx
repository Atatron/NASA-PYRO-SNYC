import { Component, type ReactNode } from 'react'
import { missingFile } from '../again'

interface Props { waiting: ReactNode; children: ReactNode }
interface State { error: Error | null; opening: boolean }

/** Keeps the rest of the site standing when one part fails. If a file did not arrive, the page opens itself again. */
export class Boundary extends Component<Props, State> {
  state: State = { error: null, opening: false }

  static getDerivedStateFromError(error: Error): Partial<State> { return { error } }

  componentDidCatch(error: Error) {
    const file = missingFile(error)
    if (file !== null && window.openAgain?.(file)) this.setState({ opening: true })
  }

  render() {
    const { error, opening } = this.state
    if (!error) return this.props.children
    if (opening) return this.props.waiting
    return (
      <div className="mx-auto max-w-[1560px] px-4 pb-16 pt-24 md:px-8 lg:px-12">
        <div role="alert" className="note-warn max-w-[80ch] px-3 py-2 text-sm">
          {missingFile(error) === null ? 'This page stopped because of an error in the program. The other pages still work.' : 'A part of this page did not arrive. Check the connection, then open the page again.'}
        </div>
        <button type="button" className="btn mt-4" onClick={() => window.location.reload()}>Open the page again</button>
      </div>
    )
  }
}
