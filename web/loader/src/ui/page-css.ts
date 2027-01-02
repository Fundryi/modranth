export const PAGE_CSS = `
:host{display:block;flex:1 1 0;min-width:0;min-height:0;height:100%;
--m-size-title:1.5rem;--m-line-title:2rem;--m-size-lead:1rem;--m-line-lead:1.5rem;--m-size-text:.875rem;--m-line-text:1.25rem;--m-size-small:.75rem;--m-line-small:1rem;
--m-space-1:.25rem;--m-space-2:.5rem;--m-space-3:.75rem;--m-space-4:1rem;--m-space-5:1.25rem;--m-space-6:1.5rem;--m-space-8:2rem;--m-space-12:3rem;
--m-list-width:17.5rem;--m-list-width-small:15.5rem;--m-inner-width:56.5rem;--m-inner-width-large:69rem;
--m-row:2.25rem;--m-row-small:2rem;--m-control-height:2.25rem;--m-field-height:2.5rem;--m-bar-height:3.5rem;--m-picture-height:14.5833rem;--m-icon:1rem;
--m-firm:color-mix(in srgb,var(--m-quiet) 25%,#787880);--m-site:var(--lightningcss-light,#85858f) var(--lightningcss-dark,#70707b);--m-spring:cubic-bezier(.3,1.5,.5,1);
--m-radius-xs:.25rem;--m-radius-s:.5rem;--m-radius-m:.75rem;--m-radius-l:1rem;
--m-mono:var(--mono-font,ui-monospace,SFMono-Regular,Menlo,Consolas,monospace);
--m-quick:140ms cubic-bezier(.22,1,.36,1);
font-weight:400;font-size:var(--m-size-text);line-height:var(--m-line-text)}
h1,h2,h3,p,ul,dl,dt,dd,figure{margin:0;padding:0;list-style:none}
button,input,textarea{margin:0;padding:0;border:0;border-radius:0;background:none;font:inherit;color:inherit;text-align:left}
button{cursor:pointer}
button:disabled{opacity:.5;cursor:default}
svg{display:block;flex:none}
:focus-visible{outline:2px solid var(--m-brand);outline-offset:2px}
h1{font-size:var(--m-size-title);line-height:var(--m-line-title);font-weight:700;color:var(--m-strong);text-wrap:balance;overflow-wrap:anywhere}
h1:focus-visible{outline:none}
h2{font-size:var(--m-size-lead);line-height:var(--m-line-lead);font-weight:600;color:var(--m-strong)}
h3,b{font-size:var(--m-size-text);line-height:var(--m-line-text);font-weight:600;color:var(--m-strong)}
p,dd{text-wrap:pretty;overflow-wrap:break-word}
.small{font-size:var(--m-size-small);line-height:var(--m-line-small)}
.start .small,.pick .small,.tick span{text-wrap:balance}
.quiet{color:var(--m-quiet)}
svg[width="16"]{width:var(--m-icon);height:var(--m-icon)}

.page{container-type:inline-size;display:flex;flex-direction:column;height:100%;overflow:hidden;border-top-left-radius:var(--radius-xl,0);background:var(--m-page)}
.split{flex:1;min-height:0;display:grid;grid-template-columns:var(--m-list-width) minmax(0,1fr);grid-template-rows:minmax(0,1fr)}

.index{display:flex;flex-direction:column;min-width:0;min-height:0;border-right:1px solid var(--m-line)}
.field{flex:none;display:flex;align-items:center;gap:var(--m-space-2);height:var(--m-field-height);margin:var(--m-space-4) var(--m-space-2) var(--m-space-2);padding:0 var(--m-space-3);border-radius:var(--m-radius-m);background:var(--m-control);color:var(--m-quiet)}
.field input{appearance:none;flex:1;min-width:0;height:var(--m-line-text);outline:none;color:var(--m-strong)}
.field input::placeholder{color:var(--m-quiet);opacity:1}
.field input::-webkit-search-cancel-button{display:none}
.field:focus-within{outline:2px solid var(--m-brand);outline-offset:0}
.x{flex:none;display:grid;place-items:center;width:var(--m-line-text);height:var(--m-line-text);border-radius:var(--m-radius-xs);color:var(--m-quiet)}
.x:hover{color:var(--m-strong)}
.scroll{flex:1;min-height:0;overflow:hidden auto;scrollbar-width:none;padding:0 var(--m-space-2) var(--m-space-4)}
.scroll::-webkit-scrollbar,.stage::-webkit-scrollbar{display:none}
.scroll{scroll-padding-top:calc(var(--m-row) + var(--m-space-1))}
.single{position:sticky;top:0;z-index:1;background:var(--m-page)}
.group h2{padding:var(--m-space-5) var(--m-space-3) var(--m-space-1);font-size:var(--m-size-small);line-height:var(--m-line-small);color:var(--m-quiet)}
.item{display:flex;align-items:center;gap:var(--m-space-2);height:var(--m-row-small);padding:0 var(--m-space-2) 0 var(--m-space-3);border-radius:var(--m-radius-s);transition:background-color var(--m-quick)}
.item:hover{background:var(--m-hover)}
.item.picked{background:var(--m-control)}
.item .name{flex:1;min-width:0;height:100%;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;color:var(--m-text)}
.item.picked .name{color:var(--m-strong)}
.item .warn{color:var(--m-warn)}
.item .setup{flex:none;font-size:var(--m-size-small);color:var(--m-quiet)}
.item .setup.own{padding:.0625rem .5rem;border-radius:var(--m-radius-s);background:color-mix(in srgb,var(--m-brand) 18%,transparent);color:var(--m-good);font-weight:600}
.major .item,.single .item{height:var(--m-row)}
.major .item .name,.single .item .name{font-weight:500;color:var(--m-strong)}
.close{flex:none;padding:var(--m-space-2);border-top:1px solid var(--m-line)}

.sw{position:relative;flex:none;width:2.25em;height:1.25em;border-radius:.625em;font-size:1.2rem;--m-track:color-mix(in srgb,var(--color-gray-stroke) 0%,var(--m-firm));background:var(--m-track,var(--m-site));transition:background-color .16s ease}
.sw::after{content:"";position:absolute;left:.1875em;top:.1875em;width:.875em;height:.875em;border-radius:50%;background:#fff;transition:transform .5s var(--m-spring),scale .5s var(--m-spring),background-color .16s}
.sw:active::after{scale:1.14 .9;transition-duration:.5s,.09s,.16s}
.sw[aria-checked="true"]{background:var(--m-brand)}
.sw[aria-checked="true"]::after{background:var(--m-on-brand);transform:translateX(1em)}
.sw.small{font-size:1rem}
.sw.idle[aria-checked="true"]{background:var(--m-control);box-shadow:inset 0 0 0 2px var(--m-warn)}
.sw.idle[aria-checked="true"]::after{background:var(--m-warn)}
.item.picked{--m-firm:color-mix(in srgb,var(--m-quiet) 25%,#888890);--m-site:var(--lightningcss-light,#85858f) var(--lightningcss-dark,var(--m-firm))}

.stage{min-width:0;overflow:hidden auto;scrollbar-width:none}
.inner{display:flex;flex-direction:column;gap:var(--m-space-6);max-width:var(--m-inner-width);margin:0 auto;padding:var(--m-space-6) var(--m-space-8) var(--m-space-12)}
.back{display:none;align-self:flex-start;align-items:center;gap:var(--m-space-1);height:var(--m-line-text);color:var(--m-text);font-weight:500}
.back:hover{color:var(--m-strong)}
.head{display:flex;align-items:center;justify-content:space-between;gap:var(--m-space-6)}
.head.main{flex-wrap:wrap;gap:var(--m-space-2) var(--m-space-6)}
.head .titles{min-width:0}
.state,.status{display:flex;align-items:center;gap:var(--m-space-2)}
.dot{flex:none;width:.5rem;height:.5rem;border-radius:50%;background:var(--m-quiet)}
.state.good .dot{background:var(--m-brand)}
.state.warn .dot{background:var(--m-warn)}
.status svg{color:var(--m-brand)}

.btn{flex:none;display:inline-flex;align-items:center;justify-content:center;height:var(--m-control-height);padding:0 var(--m-space-4);border-radius:var(--m-radius-m);background:var(--m-control);color:var(--m-strong);font-weight:600;white-space:nowrap;transition:background-color var(--m-quick)}
.btn:hover:not(:disabled){background:var(--m-line)}
.btn.primary{background:var(--m-brand);color:var(--m-on-brand)}
.btn.primary:hover{background:var(--m-brand);filter:brightness(var(--hover-brightness,1.1))}
.link{color:var(--m-strong);font-weight:500;text-decoration:underline;text-decoration-color:var(--m-quiet);text-underline-offset:3px}
.link:hover{text-decoration-color:var(--m-strong)}
.address{align-self:center;overflow-wrap:anywhere;user-select:text}

.trouble{display:grid;grid-template-columns:var(--m-icon) minmax(0,1fr);gap:var(--m-space-3);padding:var(--m-space-4);border-radius:var(--m-radius-l);background:var(--m-raised);box-shadow:inset 0 0 0 1px var(--m-line)}
.trouble>svg{margin-top:2px;color:var(--m-warn)}
.trouble.news>svg{color:var(--m-good)}
.trouble.news{box-shadow:inset 0 0 0 1px var(--m-brand)}
.trouble .words{display:grid;gap:var(--m-space-1)}
.trouble .row{display:flex;flex-wrap:wrap;gap:var(--m-space-2);margin-top:var(--m-space-2)}
.trouble .small,.trouble textarea,.trouble pre{margin-top:var(--m-space-2)}

.starts{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:var(--m-space-3)}
.start{display:flex;flex-direction:column;border-radius:var(--m-radius-l);background:var(--m-raised);box-shadow:inset 0 0 0 1px var(--m-line);overflow:hidden;transition:background-color var(--m-quick)}
.start:hover{background:var(--m-hover)}
.start[aria-checked="true"]{box-shadow:inset 0 0 0 2px var(--m-brand)}
.start.own{grid-column:1/-1}
.start.own .words{grid-template-columns:auto minmax(0,1fr);align-items:center;gap:var(--m-space-1) var(--m-space-4);padding:var(--m-space-3) var(--m-space-4)}
.start .thumb{align-self:stretch;aspect-ratio:17/6;margin:var(--m-space-2) var(--m-space-2) 0;border-radius:var(--m-radius-s);overflow:hidden}
.start .thumb svg{width:100%;height:100%}
.start .words{display:grid;gap:var(--m-space-1);padding:var(--m-space-3) var(--m-space-4) var(--m-space-4)}
.start .name{display:flex;align-items:center;gap:var(--m-space-2);min-height:var(--m-line-text)}
.radio{flex:none;width:var(--m-icon);height:var(--m-icon);border-radius:50%;box-shadow:inset 0 0 0 1.5px var(--m-quiet)}
[aria-checked="true"]>.radio,[aria-checked="true"]>.words>.name>.radio{box-shadow:inset 0 0 0 .3125rem var(--m-brand)}

.part{display:grid;gap:var(--m-space-3)}
.part .top{display:flex;align-items:center;justify-content:space-between;gap:var(--m-space-4);min-height:var(--m-control-height)}
.tiles{display:grid;grid-template-columns:repeat(auto-fill,minmax(7rem,1fr));gap:var(--m-space-3)}
.tiles.one{grid-template-columns:repeat(6,minmax(0,1fr))}
.tile{display:grid;align-content:start;gap:var(--m-space-1);min-width:0;border-radius:var(--m-radius-s)}
.tile svg{width:100%;height:auto;border-radius:var(--m-radius-s);box-shadow:0 0 0 1px var(--m-line)}
.tile span{color:var(--m-text)}
.tile:hover span{color:var(--m-strong)}
.tile[aria-checked="true"] svg{box-shadow:0 0 0 2px var(--m-page),0 0 0 4px var(--m-brand)}
.tile[aria-checked="true"] span{color:var(--m-strong);font-weight:600}
.tile:focus-visible{outline:none}
.tile:focus-visible svg{outline:2px solid var(--m-strong);outline-offset:2px;box-shadow:none}

.show{display:grid;gap:var(--m-space-3);justify-items:start}
.picture{width:100%;aspect-ratio:18/7;min-height:var(--m-picture-height);border-radius:var(--m-radius-l);overflow:hidden;background:var(--m-deep);box-shadow:0 0 0 1px var(--m-line)}
.picture:not(:has([id$="-spot"])){min-height:0}
.picture>svg{width:100%;height:100%}
.picture.with [id$="-without"],.picture.without [id$="-with"]{display:none}
.seg{display:flex;gap:var(--m-space-1);padding:var(--m-space-1);border-radius:var(--m-radius-m);background:var(--m-raised);box-shadow:inset 0 0 0 1px var(--m-line)}
.seg button{height:1.75rem;padding:0 var(--m-space-3);border-radius:var(--m-radius-s);font-weight:500;color:var(--m-text);white-space:nowrap}
.seg button:hover{color:var(--m-strong)}
.seg button[aria-pressed="true"]{background:var(--m-control);color:var(--m-strong);font-weight:600}
.seg.wrap{flex-wrap:wrap}
.seg button.on[aria-pressed="true"]{background:var(--m-brand);color:var(--m-on-brand)}
.previews{display:flex;align-items:center;gap:var(--m-space-3)}
.why{max-width:72ch;padding:var(--m-space-3) var(--m-space-4);border-radius:var(--m-radius-m);background:var(--m-raised);box-shadow:inset 0 0 0 1px var(--m-line)}
.lead{max-width:64ch;font-size:var(--m-size-lead);line-height:var(--m-line-lead);color:var(--m-strong)}
.cols{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:var(--m-space-6) var(--m-space-12);align-items:start}
.cols.one{grid-template-columns:minmax(0,1fr)}
.facts{display:grid;grid-template-columns:minmax(3.5rem,max-content) minmax(0,1fr);gap:var(--m-space-2) var(--m-space-4)}
.facts dt{color:var(--m-quiet)}
.facts dd{color:var(--m-strong)}
.opts{display:grid;gap:var(--m-space-2)}
.tick{display:flex;align-items:flex-start;gap:var(--m-space-2);color:var(--m-text)}
.tick:hover{color:var(--m-strong)}
.tick .box{flex:none;display:grid;place-items:center;width:var(--m-icon);height:var(--m-icon);margin-top:2px;border-radius:var(--m-radius-xs);box-shadow:inset 0 0 0 1.5px var(--m-quiet);color:var(--m-on-brand)}
.tick svg{width:75%;height:75%;visibility:hidden}
.tick[aria-checked="true"]{color:var(--m-strong)}
.tick[aria-checked="true"] .box{background:var(--m-brand);box-shadow:none}
.tick[aria-checked="true"] svg{visibility:visible}

.set{display:grid;scroll-margin-top:var(--m-space-6)}
.set h2{padding-bottom:var(--m-space-2)}
.line{display:flex;align-items:center;justify-content:space-between;gap:var(--m-space-8);padding:var(--m-space-4) 0;border-top:1px solid var(--m-line)}
.line .words{display:grid;gap:var(--m-space-1);min-width:0;max-width:56ch}
.line .row{flex:none;display:flex;gap:var(--m-space-2)}
.line .row.wrapped{flex:0 1 auto;flex-wrap:wrap}
.line.tall{align-items:flex-start}
.radios{flex:none;display:grid;gap:var(--m-space-3);width:18.5rem}
.pick{display:grid;grid-template-columns:var(--m-icon) minmax(0,1fr);gap:0 var(--m-space-2)}
.pick .radio{align-self:center}
.pick .small{grid-column:2;color:var(--m-quiet)}
.below>*{margin-bottom:var(--m-space-4)}
.paste{display:grid;justify-items:start;gap:var(--m-space-2)}
textarea,pre{box-sizing:border-box;width:100%;padding:var(--m-space-2) var(--m-space-3);border-radius:var(--m-radius-s);background:var(--m-control);color:var(--m-strong);font:var(--m-size-small)/var(--m-line-small) var(--m-mono)}
textarea{display:block;min-height:7rem;resize:vertical}
textarea::placeholder{color:var(--m-quiet);opacity:1}
pre{margin:0;background:var(--m-page);color:var(--m-text);white-space:pre-wrap;overflow-wrap:anywhere;user-select:text}

.hits{display:grid}
.hit{display:flex;align-items:center;justify-content:space-between;gap:var(--m-space-6);padding:var(--m-space-3) 0;border-top:1px solid var(--m-line)}
.hit .words{display:grid;gap:var(--m-space-1);min-width:0}
.hit p{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.open{justify-self:start;font-weight:600;color:var(--m-strong)}
.open:hover{text-decoration:underline;text-underline-offset:3px}
.none{display:grid;gap:var(--m-space-3);justify-items:start;margin-top:calc(-1*var(--m-space-3))}

.bar{flex:none;display:flex;align-items:center;justify-content:space-between;gap:var(--m-space-6);height:var(--m-bar-height);padding:0 var(--m-space-8) 0 var(--m-space-6);background:var(--m-raised);border-top:1px solid var(--m-line);color:var(--m-strong)}
.bar span{min-width:0}

@supports (transition-timing-function:linear(0,1)){
:host{--m-spring:linear(0,.0895,.29,.52,.731,.895,1.01,1.07,1.09,1.09,1.08,1.05,1.03,1.02,1,.995,.992,.991,.992,.994,.996,.998,.999,1)}
}
@container (min-width:93.75rem){
.inner{max-width:var(--m-inner-width-large)}
}
@container (max-width:68.75rem){
.split{grid-template-columns:var(--m-list-width-small) minmax(0,1fr)}
.inner{padding:var(--m-space-6) var(--m-space-6) var(--m-space-12)}
.cols{grid-template-columns:minmax(0,1fr)}
.line{gap:var(--m-space-6)}
.line.tall{flex-direction:column;gap:var(--m-space-3)}
.radios{width:auto}
}
@container (max-width:52.5rem){
.starts{grid-template-columns:minmax(0,1fr)}
.start{flex-direction:row;align-items:center}
.start .thumb{align-self:center;flex:none;width:12.75rem;margin:var(--m-space-2) 0 var(--m-space-2) var(--m-space-2)}
.start .words{padding:var(--m-space-2) var(--m-space-4)}
.tiles.one{grid-template-columns:repeat(3,minmax(0,1fr))}
.line:has(>.row){flex-direction:column;align-items:flex-start;gap:var(--m-space-3)}
}
@container (max-width:47.5rem){
.split{grid-template-columns:minmax(0,1fr)}
.split.inside .index,.split:not(.inside,.empty) .stage{display:none}
.split.empty:not(.inside){grid-template-rows:auto minmax(0,1fr)}
.index{border-right:0}
.back{display:inline-flex}
.line{flex-direction:column;align-items:flex-start;gap:var(--m-space-3)}
.bar{padding:0 var(--m-space-6)}
}
@media (prefers-reduced-motion:reduce){*,*::after{transition:none!important}}
@media (forced-colors:active){
.sw,.box,.radio,.start,.seg,.trouble{border:1px solid ButtonText}
.sw::after{background:ButtonText}
.sw[aria-checked="true"]::after,[aria-checked="true"]>.radio,[aria-checked="true"]>.words>.name>.radio,.tick[aria-checked="true"] .box{background:Highlight}
.item.picked,.seg button[aria-pressed="true"]{outline:1px solid Highlight}
}
.line.level{flex-direction:row;align-items:flex-start;padding-bottom:var(--m-space-3)}
.programs{display:grid;gap:var(--m-space-1)}
.programs .state{align-items:baseline;color:var(--m-quiet)}
.programs .dot{position:relative;top:-1px}
.programs .state:not(.good) .dot{background:none;box-shadow:inset 0 0 0 1.5px var(--m-quiet)}
.programs .state b{unicode-bidi:isolate}
.programs .state.good{color:var(--m-text)}
.more{display:inline-flex;align-items:center;gap:var(--m-space-2);color:var(--m-quiet)}
.more:hover{color:var(--m-strong)}
.more .chev{flex:none;width:.375rem;height:.375rem;border:solid currentColor;border-width:0 1.5px 1.5px 0;transform:rotate(-45deg);transition:transform var(--m-quick)}
.more[aria-expanded="true"] .chev{transform:rotate(45deg)}
.points{display:grid;gap:var(--m-space-1);max-width:72ch;text-wrap:pretty;padding-left:1.125rem;list-style:disc}
.points li::marker{color:var(--m-quiet)}
.setup .line{border-top:0}
.setup>button:not([hidden])+div .line{padding-top:0}
.setup>button:not([hidden])+div .line b{display:none}
`
