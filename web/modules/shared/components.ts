interface Component {
  props?: Record<string, unknown>
  attrs?: Record<string, unknown>
  exposed?: Record<string, unknown> | null
  subTree?: unknown
  isUnmounted?: boolean
}

export type AppComponent = Required<Pick<Component, 'props' | 'attrs' | 'exposed' | 'isUnmounted'>>

export function findComponent(fits: (component: AppComponent) => boolean): AppComponent | null {
  const search = (node: unknown): AppComponent | null => {
    if (typeof node !== 'object' || node === null) return null
    const { component, suspense, children } = node as { component?: Component | null; suspense?: { activeBranch?: unknown } | null; children?: unknown }
    if (component) return component.props && component.attrs && fits(component as AppComponent) ? (component as AppComponent) : search(component.subTree)
    if (suspense) return search(suspense.activeBranch)
    if (!Array.isArray(children)) return null
    for (const child of children) {
      const found = search(child)
      if (found) return found
    }
    return null
  }
  return search((document.querySelector('#app') as { _vnode?: unknown } | null)?._vnode)
}
