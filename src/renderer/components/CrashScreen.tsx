import { Component, type ReactNode } from 'react'

export class CrashScreen extends Component<{ children: ReactNode }, { error: Error | null }> {
  state = { error: null as Error | null }

  static getDerivedStateFromError(error: Error) {
    return { error }
  }

  componentDidCatch(error: Error) {
    console.error(error)
  }

  render() {
    const { error } = this.state
    if (!error) return this.props.children
    return (
      <div className="flex h-screen flex-col items-center justify-center gap-4 px-8 text-center">
        <h1 className="font-display text-xl text-text">Something broke on this page</h1>
        <p className="max-w-[520px] break-words text-xs text-faint">{error.message}</p>
        <button
          onClick={() => {
            window.location.hash = '#/'
            window.location.reload()
          }}
          className="rounded-lg border border-[var(--line)] px-4 py-2 text-sm text-muted hover:text-text"
        >
          Reload MCSR Client
        </button>
      </div>
    )
  }
}
