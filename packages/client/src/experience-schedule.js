// Interaction reference: DeepSeek Harness Timeline, Schedule.tsx and TimeScale.ts.
// Experiences are points, so nearby items share a selectable marker instead of
// acquiring an invented duration. Both lanes use the same elapsed-time scale.
import { createElement as h, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { translate as t, getClientUiSettings } from './i18n.js'

const minute = 60000
const steps = [1,2,5,10,15,30,60,120,180,360,720,1440,2880,4320,10080,20160,43200,86400,525600]
const lanes = ['mood','growth']
const clamp = (n,lo,hi) => Math.max(lo,Math.min(hi,n))
const clock = at => new Date(at).toLocaleTimeString(getClientUiSettings().locale,{hour:'2-digit',minute:'2-digit',hour12:false})
const day = at => new Date(at).toLocaleDateString(getClientUiSettings().locale,{month:'short',day:'numeric'})
const stamp = at => day(at) + ' ' + clock(at)
const inset = 40

export function scheduleMarks(groups, lane, msPerPixel) {
  const marks = []
  for (const group of groups) {
    const items = group.items.filter(item => item.type === lane)
    if (!items.length) continue
    const last = marks.at(-1)
    if (last && last.at - group.at < 70 * msPerPixel) last.groups.push({ ...group, items })
    else marks.push({ at:group.at, groups:[{ ...group, items }] })
  }
  return marks
}

export function scheduleTicks(newest, oldest, msPerPixel) {
  const step = (steps.find(n => n * minute >= 76 * msPerPixel) ?? steps.at(-1)) * minute
  const offset = new Date(newest).getTimezoneOffset() * minute
  const ticks = []
  for (let at = Math.floor((newest-offset)/step)*step+offset; at >= oldest; at -= step) {
    ticks.push({at, major:true, label:step >= 86400000 || clock(at)==='00:00' ? day(at) : clock(at)})
    if (at-step/2 >= oldest) ticks.push({at:at-step/2,major:false,label:''})
  }
  return ticks
}

export function ExperienceSchedule({ groups, selected, choose, title, label, summary, more, empty, active }) {
  const scroll = useRef(null), pending = useRef(null)
  const [now,setNow] = useState(Date.now)
  const [focus,setFocus] = useState(null)
  const [size,setSize] = useState(560)
  const [top,setTop] = useState(0)
  const [scale,setScale] = useState(null)
  const first = groups[0]?.at ?? now, last = groups.at(-1)?.at ?? now
  const end = Math.max(now,first)
  const unit = scale ?? clamp((first-(groups[Math.min(groups.length-1,6)]?.at ?? first))/Math.max(200,size-130),minute/10,minute*18)
  const span = Math.max(size, (end-last)/unit + inset + size*.75)
  const height = Math.min(6000000,span)
  const ratio = (span-size)/Math.max(1,height-size) || 1
  const position = at => inset + (end-at)/unit
  const offset = top*ratio
  const y = at => position(at)-offset+top
  const ticks = scheduleTicks(end-Math.max(0,offset-size-inset)*unit,end-(offset+2*size)*unit,unit)
  const [cluster,setCluster] = useState(null)
  const jump = at => {
    const el=scroll.current
    if (el) { el.scrollTop = Math.max(0,(position(at)-inset-12)/ratio); setTop(el.scrollTop) }
  }
  const zoom = (factor,anchor=size/2) => {
    const next=clamp(unit*factor,1000,86400000)
    if(next===unit)return
    pending.current={at:end-(offset+anchor-inset)*unit,anchor}
    setScale(next);setCluster(null)
  }
  useLayoutEffect(()=>{
    const el=scroll.current
    if(!el || typeof ResizeObserver==='undefined')return
    const observer=new ResizeObserver(()=>{if(el.clientHeight)setSize(el.clientHeight)})
    observer.observe(el)
    return ()=>observer.disconnect()
  },[])
  useEffect(()=>{const timer=setInterval(()=>setNow(Date.now()),60000);return ()=>clearInterval(timer)},[])
  // Keep the same instant in view as the live clock advances while reading history.
  const previousEnd=useRef(end)
  useLayoutEffect(()=>{
    const elapsed=end-previousEnd.current
    previousEnd.current=end
    const el=scroll.current
    if(el && elapsed && top>0 && !pending.current){
      el.scrollTop=(offset+elapsed/unit)/ratio
      setTop(el.scrollTop)
    }
  },[end])
  const initialized=useRef(false)
  useLayoutEffect(()=>{
    if(!groups.length || !scroll.current)return
    if(!initialized.current){initialized.current=true;setScale(unit);if(position(first)>size*.7)jump(first)}
    if(pending.current){
      const {at,anchor}=pending.current
      scroll.current.scrollTop=Math.max(0,(position(at)-anchor)/ratio)
      setTop(scroll.current.scrollTop)
      pending.current=null
    }
  },[unit,groups.length,size])
  useLayoutEffect(()=>{
    if(!active || !scroll.current)return
    scroll.current.closest?.('.dcc-body')?.scrollTo?.(0,0)
    if(!selected)return
    const group=groups.find(g=>g.id===selected)
    if(group && (position(group.at)<offset || position(group.at)>offset+size-64))jump(group.at)
  },[active,selected])
  useEffect(()=>{
    const el=scroll.current
    if(!el)return
    const wheel=e=>{
      if(!(e.ctrlKey||e.metaKey)||!e.deltaY)return
      e.preventDefault()
      zoom(Math.exp(clamp(e.deltaY*(e.deltaMode===1?16:e.deltaMode===2?size:1),-200,200)/300),e.clientY-el.getBoundingClientRect().top)
    }
    el.addEventListener('wheel',wheel,{passive:false})
    return ()=>el.removeEventListener('wheel',wheel)
  })
  const control=(text,fn,props={})=>h('button',{type:'button',onClick:fn,...props},text)
  const open=(g,lane)=>{setCluster(null);choose(g.id,lane)}
  const columns=focus==='mood'?'var(--ruler) minmax(0,1fr) 60px':focus==='growth'?'var(--ruler) 60px minmax(0,1fr)':'var(--ruler) minmax(0,1fr) minmax(0,1fr)'
  return h('div',{className:'dtx-schedule',hidden:!active,style:{'--columns':columns}},
    h('div',{className:'dtx-tools'},
      h('span',null,t('experiences.rulerHelp')),
      control(t('experiences.latest'),()=>jump(first),{disabled:!groups.length}),
      control(t('experiences.now'),()=>jump(end)),
      control('−',()=>zoom(2),{'aria-label':t('experiences.zoomOut'),disabled:unit>=86400000}),
      control('+',()=>zoom(.5),{'aria-label':t('experiences.zoomIn'),disabled:unit<=1000})),
    h('div',{className:'dtx-frame'},
      h('div',{className:'dtx-head'},h('span',null,t('experiences.time')),lanes.map(lane=>
        control(t('experiences.'+lane),()=>setFocus(focus===lane?null:lane),{key:lane,'data-lane':lane,'aria-pressed':focus===lane,title:t('experiences.focusLane')}))),
      h('div',{ref:scroll,className:'dtx-scroll',tabIndex:0,role:'region','aria-label':t('experiences.list'),
        onScroll:e=>setTop(e.currentTarget.scrollTop),onKeyDown:e=>{if(['+','=','-'].includes(e.key)){e.preventDefault();zoom(e.key==='-'?2:.5)}}},
        h('div',{className:'dtx-plane',style:{height}},
          ticks.filter(tick=>position(tick.at)>inset+48).map(tick=>h('div',{key:tick.at,className:'dtx-tick','data-major':tick.major,style:{top:y(tick.at)}},h('time',null,tick.label))),
          h('div',{className:'dtx-now',style:{top:y(end)}},h('time',null,t('experiences.now'),h('br'),day(end),h('br'),clock(end))),
          h('div',{className:'dtx-columns'},h('div',null),lanes.map(lane=>h('div',{key:lane,className:'dtx-lane','data-lane':lane,'data-focus':focus===lane},
            scheduleMarks(groups,lane,unit).filter(mark=>position(mark.at)>=offset-size && position(mark.at)<=offset+2*size)
              .map(mark=>{
                const g=mark.groups[0], item=g.items[0], count=mark.groups.length
                const text=title(item), state=label(item)
                return h('button',{type:'button',key:g.id,className:'dtv-experience-row','data-muted':item.revoked||item.status!=='applied',
                  'aria-current':mark.groups.some(x=>x.id===selected),'aria-label':[stamp(mark.at),text,state,count>1?t('experiences.bundle',{count}):''].join(' '),
                  title:text,style:{top:y(mark.at)},onClick:()=>count>1?setCluster({groups:mark.groups,lane}):open(g,lane)},
                  h('span',{className:'dtx-meta'},h('time',null,clock(mark.at)),h('span',null,state),count>1&&h('b',null,'×'+count)),
                  h('strong',null,text),h('small',null,summary(item)))
              })))),
          !groups.length&&h('div',{className:'dtx-empty'},empty))),
      groups.length>0&&h('div',{className:'dtx-foot'},stamp(end-Math.max(0,offset-inset)*unit),more),
      cluster&&h('div',{className:'dtx-cluster'},control(t('experiences.back'),()=>setCluster(null)),
        h('h3',null,t('experiences.bundle',{count:cluster.groups.length})),
        cluster.groups.map(g=>{
          const item=g.items[0]
          const source=item.sessionId || item.refs?.[0]?.sessionId
          const time=new Date(g.at).toLocaleString(getClientUiSettings().locale,{hour12:false})
          return control([time,title(item),summary(item),source].filter(Boolean).join('  ·  '),()=>open(g,cluster.lane),{key:g.id})
        })))
  )
}
