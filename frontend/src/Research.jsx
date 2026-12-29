import React,{useEffect,useRef,useState} from 'react';
import {Send,FileText,Plus,MessageSquare,CheckCircle,AlertCircle} from 'lucide-react';
import {Heading,AccessGate,ErrorNotice,Loading,SourceButton} from './shared.jsx';
export default function Research({connected,onConnect,onNavigate,messages,asking,onAsk,onClear}){
  const [question,setQuestion]=useState(''),[error,setError]=useState(''),[pending,setPending]=useState('');
  const end=useRef(null);
  useEffect(()=>{end.current?.scrollIntoView({block:'nearest',behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth'});},[messages.length,asking]);
  async function submit(e){e.preventDefault();const text=question.trim();if(!text||asking)return;setError('');setPending(text);setQuestion('');try{await onAsk(text);}catch(e){setError(e.message);setQuestion(text);}finally{setPending('');}}
  const latest=messages.at(-1),sources=latest?.citations||[];
  return <section className="research-page"><Heading title="Research" description="Ask questions grounded in your uploaded documents.">{connected&&<button className="btn outline" disabled={asking} onClick={()=>{onClear();setError('');}}><Plus size={17}/> New research</button>}</Heading>
    {!connected?<AccessGate onConnect={onConnect}/>:<div className="research-layout"><div className="conversation">
      <div className="messages">
        {messages.length===0&&!asking&&<div className="research-welcome"><img src="/eagle.png" alt=""/><h2>What would you like to discover?</h2><p>Ask about indexed documents and the connected knowledge graph.</p></div>}
        {messages.map((item,i)=><article className="exchange" key={item.history_id??i}><div className="question"><MessageSquare size={17}/><h3>{item.question}</h3></div><div className="answer"><div className={item.supported?'answer-status supported':'answer-status unsupported'}>{item.supported?<CheckCircle size={15}/>:<AlertCircle size={15}/>} {item.supported?'Supported by documents':'Insufficient evidence'}</div><div className="answer-body">{item.answer}</div>{item.citations?.length>0&&<div className="citations"><h4>Citations</h4>{item.citations.map((s,j)=><div className="citation" key={s.chunk_id??j}><span>[{j+1}]</span><SourceButton source={s} onNavigate={onNavigate}/></div>)}</div>}{item.graph_available===false&&<p className="small muted">Graph service unavailable for this answer.</p>}</div></article>)}
        {asking&&<div className="exchange"><h3>{pending||'Research in progress'}</h3><Loading text="Searching indexed sources…"/></div>}
        <div ref={end}/>
      </div>
      <ErrorNotice message={error}/>
      <form className="composer" onSubmit={submit}><textarea rows={2} value={question} onChange={e=>setQuestion(e.target.value)} placeholder="Ask a question about your research…" aria-label="Research question" disabled={asking} onKeyDown={e=>{if(e.key==='Enter'&&!e.shiftKey&&!e.nativeEvent.isComposing){e.preventDefault();e.currentTarget.form?.requestSubmit();}}}/><button className="btn gold" disabled={asking||!question.trim()} aria-label="Send question"><Send size={19}/></button></form>
    </div><aside className="sources-panel"><h3>Sources</h3>{sources.length?sources.map((s,i)=><article key={s.chunk_id??i} className="source-card"><FileText size={19}/><SourceButton source={s} onNavigate={onNavigate}/><p className="small muted">{s.text}</p>{Number.isFinite(s.score)&&<small>Retrieval score: {s.score.toFixed(3)}</small>}</article>):<p className="muted small">Cited evidence will appear here when an answer has supporting sources.</p>}</aside></div>}
  </section>;
}
