export const experiencesCss = `
.dtv-experiences{width:min(1040px,calc(100vw - 24px));max-width:calc(100vw - 24px)}
.dtv-experience-view{position:relative;flex:1 1 0;min-height:0;min-width:0;container-type:inline-size}
.dtv-experience-view .dtv-experiences{position:absolute;inset:0;width:100%;max-width:none;height:100%;border:0;box-shadow:none}
.dtv-experience-view .dcc-body{flex:1;width:100%;max-width:1140px;margin-inline:auto;box-sizing:border-box}
.dtv-experiences .dcc-body{display:block;overflow:auto}
.dtv-experiences .dcc-actions{display:flex;flex-wrap:wrap;gap:8px;margin-block:12px}
.dtv-experiences .dcc-header{gap:10px}.dtv-experiences .dcc-title{margin:0;flex:1}
.dtv-experiences .dcc-button[aria-pressed=true]{font-weight:700;border-color:var(--dsw-alias-state-business-primary,#2677d9);background:color-mix(in srgb,var(--dsw-alias-state-business-primary,#2677d9) 12%,var(--dsw-alias-bg-base,#fff))}
.dtv-experience-filters{display:flex;flex-wrap:wrap;gap:10px;margin-block:16px}.dtv-experience-filters>.dcc-field{flex:1 1 125px;min-width:0}
.dtv-experiences h3{font-size:16px;margin:0 0 12px}.dtv-experiences h4{font-size:14px;margin:18px 0 8px}.dtv-experiences p{line-height:1.65;overflow-wrap:anywhere}
.dtv-experience-impact{padding-bottom:20px;margin-bottom:20px;border-bottom:1px solid var(--dsw-alias-border-l2,#d8dee8)}
.dtv-experience-values{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px;margin-block:14px}
.dtv-experience-values strong{font-size:12px}.dtv-experiences pre{white-space:pre-wrap;overflow-wrap:anywhere;font:inherit;font-size:12px;line-height:1.7;max-height:300px;overflow:auto;background:var(--dsw-alias-bg-l1,#f2f4f7);padding:12px;border-radius:8px}
.dtv-experience-preview{padding:20px;border:1px solid var(--dsw-alias-border-l2,#d8dee8);border-radius:12px;margin-top:20px}
.dtv-experiences :is(button,input,select,[tabindex]):focus-visible{outline:2px solid var(--dsw-alias-state-business-primary,#2677d9);outline-offset:2px}
.dtv-experiences button:disabled{cursor:default;opacity:.55}.dtv-experiences ::selection{background:color-mix(in srgb,var(--dsw-alias-state-business-primary,#2677d9) 25%,transparent)}
.dtv-experiences{--paper:var(--dsw-alias-bg-base,#fff);--ink:var(--dsw-alias-label-primary,#19212b);--soft:var(--dsw-alias-label-secondary,#606872);--line:var(--dsw-alias-border-l1,#e6e8ec);--blue:var(--dsw-alias-state-business-primary,#4075e9);container-type:inline-size}
.dtv-experiences .dcc-body{display:flex;flex:1;flex-direction:column;gap:10px;padding:0 16px 16px}
.dtv-experiences .dcc-body>*{flex-shrink:0}
.dtv-experiences .dcc-body>p:empty{display:none}
.dtx-scopes{display:flex;gap:20px;border-bottom:1px solid var(--line)}
.dtv-experiences .dtx-scopes .dcc-button{position:relative;border:0;border-radius:0;padding:10px 0;background:none;color:var(--soft);font-size:14px}
.dtv-experiences .dtx-scopes .dcc-button[aria-pressed=true]{color:var(--blue);font-weight:600}
.dtx-scopes [aria-pressed=true]::after{content:'';position:absolute;inset:auto 0 -1px;height:2px;background:currentColor}
.dtx-options{font-size:12px;color:var(--soft)}
.dtx-options summary{cursor:pointer;width:fit-content;margin-left:auto;line-height:24px}
.dtx-options[open] summary{margin-bottom:12px}
.dtx-diagnostics{color:var(--soft);align-items:center;line-height:24px;width:fit-content;max-width:calc(100% - 100px)}
.dtx-options:not([open])+.dtx-diagnostics{margin-top:-34px}
.dtx-diagnostics input{accent-color:var(--blue);margin:0}
.dtx-schedule:not([hidden]){display:flex;flex:1 0 300px;min-height:300px;flex-direction:column;gap:10px;min-width:0;--ruler:68px;font-size:13px}
.dtx-tools,.dtx-foot,.dtx-return{display:flex;align-items:center;gap:6px;color:var(--soft);font-size:12px}
.dtx-tools>span{margin-right:auto}
.dtx-schedule button{font:inherit;color:inherit;cursor:pointer;min-width:0}
.dtx-tools button,.dtx-cluster button{border:1px solid var(--line);border-radius:6px;background:var(--paper);padding:5px 9px;min-height:29px;min-width:30px}
.dtx-tools button:hover,.dtx-cluster button:hover,.dtx-head button:hover{background:var(--dsw-alias-bg-hover,#eef1f7)}
.dtx-frame{position:relative;display:flex;flex:1;min-height:0;flex-direction:column;border:1px solid color-mix(in srgb,var(--soft) 40%,var(--paper));border-radius:10px;overflow:hidden}
.dtx-head,.dtx-columns{display:grid;grid-template-columns:var(--columns);transition:grid-template-columns .2s ease}
.dtx-head{flex:none;min-height:40px;border-bottom:1px solid var(--line);overflow:hidden;scrollbar-gutter:stable}
.dtx-head>span{align-self:center;text-align:center;font-size:11px;color:var(--soft)}
.dtx-schedule [data-lane=mood]{--accent:#498bf6}
.dtx-schedule [data-lane=growth]{--accent:#8554dc}
.dtx-head button,.dtx-lane{border:0;border-inline-start:1px solid var(--line);background:transparent}
.dtx-head button{font-weight:550;display:flex;gap:6px;align-items:center;justify-content:center;padding:0}
.dtx-head button:before{content:'';background:var(--accent);width:7px;height:7px;border-radius:50%}
.dtx-head button[aria-pressed=true]{box-shadow:inset 0 -2px var(--accent);background:color-mix(in srgb,var(--accent) 6%,var(--paper))}
.dtx-scroll{flex:1;min-height:0;overflow:auto;scrollbar-gutter:stable;overscroll-behavior:contain;overflow-anchor:none}
.dtx-plane,.dtx-lane{position:relative}
.dtx-columns{position:absolute;inset:0;pointer-events:none}
.dtx-lane{container-type:inline-size}
.dtx-lane[data-focus=true]{background:color-mix(in srgb,var(--accent) 2%,transparent)}
.dtx-tick,.dtx-now{position:absolute;inset-inline:0;border-top:1px solid color-mix(in srgb,var(--line) 55%,transparent);pointer-events:none}
.dtx-tick[data-major=true]{border-color:color-mix(in srgb,var(--soft) 22%,var(--paper))}
.dtx-now{border-color:var(--blue);color:var(--blue)}
.dtx-plane time{font-variant-numeric:tabular-nums}
.dtx-tick time,.dtx-now time{display:block;width:calc(var(--ruler) - 12px);padding-inline:6px;font-size:11px;line-height:15px}
.dtx-tick time{transform:translateY(-50%);background:var(--paper)}
.dtx-now time{padding-top:3px}
.dtx-lane .dtv-experience-row{position:absolute;inset-inline:5px;box-sizing:border-box;pointer-events:auto;display:flex;flex-direction:column;align-items:stretch;gap:1px;height:64px;padding:6px 9px;text-align:start;border:1px solid color-mix(in srgb,var(--accent) 27%,var(--line));border-inline-start:3px solid var(--accent);border-radius:5px;background:color-mix(in srgb,var(--accent) 8%,var(--paper));overflow:hidden;color:var(--ink)}
.dtx-lane .dtv-experience-row[data-muted=true]{border-style:dashed;border-inline-start-style:solid;background:var(--paper);color:var(--soft)}
.dtx-lane .dtv-experience-row:is(:hover,[aria-current=true]){border-color:var(--accent);background:color-mix(in srgb,var(--accent) 14%,var(--paper))}
.dtx-meta{display:flex;gap:8px;align-items:center;color:var(--soft);font-size:11px;line-height:15px}
.dtx-meta b{margin-left:auto;color:var(--ink)}
.dtx-lane small{font-size:12px;color:var(--soft);line-height:16px}
.dtx-lane small,.dtx-lane strong,.dtx-meta span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.dtx-lane strong{font-weight:500;font-size:13px;line-height:20px}
.dtx-empty{position:absolute;top:25%;left:var(--ruler);right:0;text-align:center;color:var(--soft);padding:10px;background:var(--paper)}
.dtx-foot{padding:6px 10px;border-top:1px solid var(--line);justify-content:space-between;font-variant-numeric:tabular-nums}
.dtx-foot button{min-height:25px;padding:2px 8px}
.dtx-cluster{position:absolute;inset:0;background:var(--paper);padding:16px;overflow:auto;display:flex;flex-direction:column;gap:10px}
.dtx-cluster button{text-align:start;overflow-wrap:anywhere}
.dtx-return{justify-content:space-between;padding-block:8px}
.dtv-experience-detail,.dtv-experience-preview{width:min(100%,760px);box-sizing:border-box;margin-inline:auto}
.dtv-experience-detail .dcc-button{overflow-wrap:anywhere;text-align:start}
@container(max-width:700px){.dtv-experience-values{grid-template-columns:minmax(0,1fr)}.dtv-experience-filters>.dcc-field{flex-basis:40%}.dtv-experience-preview{padding:14px}.dtx-tools{flex-wrap:wrap}.dtx-tools>span{flex-basis:100%}.dtx-schedule:not([hidden]){--ruler:53px}.dtv-experiences .dcc-body{padding-inline:10px}.dtx-head button{font-size:12px}}
@container(max-width:100px){.dtx-meta span,.dtx-meta b,.dtx-lane small{display:none}.dtx-lane .dtv-experience-row{padding-inline:3px;inset-inline:2px}}
@media(prefers-reduced-motion:reduce){.dtx-head,.dtx-columns{transition:none}}
`
