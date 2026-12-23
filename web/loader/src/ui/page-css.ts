export const PAGE_CSS = `
:host{display:block;min-height:100%;font-size:1rem;line-height:1.5}
.page{container-type:inline-size;display:flex;flex-direction:column;min-height:100%}
.inner{display:flex;flex-direction:column;gap:1.25rem;width:100%;max-width:68rem;margin:0 auto;padding:1.5rem}
h1,h4,dl,dd{margin:0}
h1{font-size:1.5rem;font-weight:700;line-height:1.25;color:var(--m-strong);outline:none}
h2{font-size:1.25rem;font-weight:600;line-height:1.3;color:var(--m-strong)}
h3{font-size:1rem;font-weight:600;color:var(--m-strong);outline:none}
h4{font-size:.875rem;font-weight:600;color:var(--m-strong)}
.quiet{color:var(--m-quiet)}
.small{font-size:.875rem}
.sr{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap}
.top{display:flex;align-items:flex-start;justify-content:space-between;gap:1rem}
.btn{padding:.5rem .875rem;font-size:.875rem}
.btn:disabled,.switch:disabled{opacity:.5;cursor:default;filter:none}
select:focus-visible,textarea:focus-visible,a:focus-visible{outline:2px solid var(--m-brand);outline-offset:2px}
.link{padding:0;border-radius:4px;font-size:inherit;color:var(--m-strong);text-align:left;text-decoration:underline;text-underline-offset:3px}
.link.small{font-size:.875rem}
.link:hover{color:var(--m-brand)}
.card{background:var(--m-raised);border:1px solid var(--m-line);border-radius:var(--m-radius-l)}

.status{display:grid;grid-template-columns:auto minmax(0,1fr) auto;align-items:start;gap:.25rem .625rem}
.status>svg{margin-top:.125rem;color:var(--m-brand)}
.status.warn{padding:1rem;background:var(--m-raised);border:1px solid var(--m-warn);border-radius:var(--m-radius-l)}
.status.warn>svg{color:var(--m-warn)}
.status .text{display:flex;flex-direction:column;gap:.375rem;min-width:0}
.status .headline{color:var(--m-text)}
.status.warn .headline{font-weight:600;color:var(--m-strong)}
.status ul{display:flex;flex-wrap:wrap;gap:.25rem 1rem;list-style:none}

.tools{display:flex;flex-direction:column;gap:.75rem}
.search{position:relative;display:flex;align-items:center;color:var(--m-quiet)}
.search svg{position:absolute;left:.875rem;pointer-events:none}
.search input,.field,textarea{appearance:none;width:100%;margin:0;border:0;border-radius:var(--m-radius-m);background:var(--m-control);box-shadow:inset 0 0 0 1px var(--m-line);color:var(--m-strong);font:inherit}
.search input{height:2.75rem;padding:0 1rem 0 2.625rem}
.search input::placeholder,textarea::placeholder{color:var(--m-quiet);opacity:1}
.search input::-webkit-search-cancel-button{display:none}
.tabs{display:flex;flex-wrap:wrap;gap:.375rem}
.tabs button{padding:.4375rem .875rem;border-radius:1.25rem;font-size:.875rem;font-weight:600;color:var(--m-text)}
.tabs button:hover{background:var(--m-control);color:var(--m-strong)}
.tabs button[aria-pressed="true"]{background:var(--color-button-bg-selected,var(--m-control));color:var(--color-button-text-selected,var(--m-brand))}

.group{display:flex;flex-direction:column;gap:.75rem}
.group+.group{margin-top:.75rem}
.none{padding:3rem 1rem;text-align:center}
.none .btn{margin-top:1rem}

.feature{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:.75rem 1.25rem;padding:1.125rem 1.25rem;scroll-margin:1.5rem 0 6rem}
.feature.pictured{grid-template-columns:12.5rem minmax(0,1fr) auto}
.feature.found{animation:m-found 1.6s ease-out}
@keyframes m-found{0%,60%{box-shadow:0 0 0 2px var(--m-brand)}}
.picture{overflow:hidden;align-self:start;border-radius:var(--m-radius-m);background:var(--m-page);line-height:0}
.picture svg{display:block;width:100%;height:auto}
.about{display:flex;flex-direction:column;gap:.25rem;min-width:0;overflow-wrap:anywhere}
.name{display:flex;flex-wrap:wrap;align-items:baseline;gap:.125rem .75rem}
.state{display:inline-flex;align-items:center;gap:.375rem;font-size:.875rem;color:var(--m-quiet)}
.state::before{content:"";flex:none;width:.5rem;height:.5rem;border-radius:50%;background:var(--m-quiet)}
.state.good::before{background:var(--m-brand)}
.state.warn{color:var(--m-warn)}
.state.warn::before{background:var(--m-warn)}
.facts{display:grid;grid-template-columns:auto minmax(0,1fr);gap:.125rem .75rem;font-size:.875rem;color:var(--m-quiet)}
.below{grid-column:1/-1;display:flex;flex-direction:column;gap:.75rem;padding-top:.875rem;border-top:1px solid var(--m-line)}
.trouble{align-items:flex-start;gap:.375rem;font-size:.875rem}
pre{align-self:stretch;margin:0;padding:.625rem .75rem;border-radius:var(--m-radius-s);background:var(--m-page);color:var(--m-text);font:.8125rem/1.5 var(--mono-font,ui-monospace,SFMono-Regular,Menlo,Consolas,monospace);white-space:pre-wrap;overflow-wrap:anywhere;user-select:text}
.below .themes{margin-top:0}
.options{display:flex;flex-direction:column;gap:.75rem}
.more{display:inline-flex;align-items:center;gap:.25rem;align-self:flex-start;margin-top:.25rem;padding:.125rem 0;border-radius:4px;font-size:.875rem;font-weight:500;color:var(--m-quiet)}
.more:hover{color:var(--m-strong)}
.more svg{transition:transform 120ms}
.more[aria-expanded="true"] svg{transform:rotate(180deg)}

.switch{position:relative;flex:none;align-self:start;width:3rem;height:1.5rem;border-radius:.75rem;background:var(--m-control);box-shadow:inset 0 0 0 1px var(--m-line);transition:background-color 120ms}
.switch::after{content:"";position:absolute;top:.25rem;left:.25rem;width:1rem;height:1rem;border-radius:50%;background:var(--m-quiet);transition:transform 120ms}
.switch[aria-checked="true"]{background:var(--m-brand);box-shadow:none}
.switch[aria-checked="true"]::after{transform:translateX(1.5rem);background:var(--m-on-brand)}
.switch.idle[aria-checked="true"]{background:var(--m-control);box-shadow:inset 0 0 0 1px var(--m-warn)}
.switch.idle[aria-checked="true"]::after{background:var(--m-strong)}

.option{display:flex;align-items:flex-start;gap:.625rem;width:fit-content;max-width:100%;color:var(--m-text);cursor:pointer}
.option.field-row{align-items:center;flex-wrap:wrap;cursor:default}
.option input[type="checkbox"],.option input[type="radio"]{appearance:none;position:relative;flex:none;width:1.125rem;height:1.125rem;margin:.1875rem 0 0;border-radius:.25rem;background:var(--m-control);box-shadow:inset 0 0 0 1px var(--m-quiet);cursor:inherit}
.option input[type="radio"]{border-radius:50%}
.option input:checked{background:var(--m-brand);box-shadow:none}
.option input[type="checkbox"]:checked::after{content:"";position:absolute;left:.375rem;top:.1875rem;width:.25rem;height:.5rem;border:solid var(--m-on-brand);border-width:0 2px 2px 0;transform:rotate(45deg)}
.option input[type="radio"]:checked::after{content:"";position:absolute;inset:.3125rem;border-radius:50%;background:var(--m-on-brand)}
.option select,.option input[type="color"]{height:2.25rem;margin:0;border:0;border-radius:var(--m-radius-s);background:var(--m-control);box-shadow:inset 0 0 0 1px var(--m-line);color:var(--m-strong);font:inherit;cursor:pointer}
.option select{padding:0 .5rem}
.option input[type="color"]{width:3rem;padding:.25rem}
.option b{display:block;font-weight:600;color:var(--m-strong)}

.setting{display:flex;flex-direction:column;gap:.75rem;padding:1.125rem 1.25rem}
.setting .row{display:flex;align-items:flex-start;justify-content:space-between;gap:.75rem 1.25rem}
.setting .row>:first-child{min-width:0}
.setting .row>.btn,.setting .row>.actions{flex:none}
.actions{display:flex;flex-wrap:wrap;align-items:center;gap:.5rem}
.choices{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:.75rem}
.choices .option{width:auto;padding:.875rem 1rem;border-radius:var(--m-radius-m);box-shadow:inset 0 0 0 1px var(--m-line);font-size:.875rem;line-height:1.45}
.choices .option:hover{background:var(--m-control)}
.choices .option:has(input:checked){box-shadow:inset 0 0 0 2px var(--m-brand)}
.choices b{margin-bottom:.125rem;font-size:1rem}
.choice{display:flex;flex-direction:column;gap:.625rem}
.choice h2{font-size:1rem}
.count{display:block;margin-top:.25rem;color:var(--m-quiet)}
.column{display:flex;flex-direction:column;gap:.5rem}
.links{gap:.375rem 1.25rem}
textarea{min-height:7rem;padding:.625rem .75rem;border-radius:var(--m-radius-s);resize:vertical;font-family:var(--mono-font,ui-monospace,SFMono-Regular,Menlo,Consolas,monospace);font-size:.8125rem}

.bar{position:sticky;bottom:0;z-index:1;margin-top:auto;padding:.75rem 1.5rem;background:var(--m-raised);border-top:1px solid var(--m-line)}
.bar>div{display:flex;align-items:center;justify-content:space-between;gap:1rem;max-width:65rem;margin:0 auto;color:var(--m-strong)}

@container (max-width:46rem){
.choices{grid-template-columns:minmax(0,1fr)}
}
@container (max-width:40rem){
.inner{padding:1rem}
.feature.pictured{grid-template-columns:minmax(0,1fr) auto}
.picture{grid-column:1/-1;max-width:20rem}
.status{grid-template-columns:auto minmax(0,1fr)}
.status>.btn{grid-column:2;justify-self:start;margin-top:.5rem}
.facts{grid-template-columns:minmax(0,1fr)}
.facts dd+dt{margin-top:.25rem}
.setting .row:not(.keep){flex-direction:column}
.bar{padding:.75rem 1rem}
}
@media (prefers-reduced-motion:reduce){.switch,.switch::after,.more svg{transition:none}.feature.found{animation:none;outline:2px solid var(--m-brand)}}
@media (forced-colors:active){.switch{border:1px solid ButtonText}.switch::after{background:ButtonText}.switch[aria-checked="true"]::after{background:Highlight}}
`
