import type { ReadyApi, StartApi } from '../../../loader/src/api.ts'

const SCREEN = '.splash-screen'
const NO_FADE = '.splash-fade-leave-active{transition-duration:0s!important}'
const GONE = `${SCREEN}{visibility:hidden!important}`
const DRAWN = '[data-library-page-background] :is([data-instance-id], .dot-pattern)'
const ASKS = '[data-modal-root]'

let styles: Array<() => void> = []

export function withoutFade(api: StartApi): void {
  styles = [api.addStyle(NO_FADE)]
}

export function endWithLibrary(api: ReadyApi): void {
  const loading = api.rootProvide<{ pending?: { value?: boolean } }>('modrinth:loadingState')
  const has = (selector: string) => !!document.querySelector(selector)
  const look = () => {
    if (!has(SCREEN)) {
      stop()
      for (const remove of styles.splice(0)) remove()
    } else if (styles.length === 1 && loading?.pending?.value === false && api.route().path === '/' && has('.app-title-bar') && has(DRAWN) && !has(ASKS)) {
      styles.push(api.addStyle(GONE))
    }
  }
  const stop = api.onDomChange(look)
  look()
}
