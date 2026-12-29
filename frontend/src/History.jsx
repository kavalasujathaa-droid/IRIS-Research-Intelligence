import React,{useEffect,useState} from 'react';
import {Search,MessageSquare,ChevronDown,ChevronRight,CheckCircle,AlertCircle} from 'lucide-react';
import {api,asList} from './api.js';
import {Heading,AccessGate,ErrorNotice,Loading,SourceButton} from './shared.jsx';
export default function History({connected,onConnect,onNavigate}){
  const [items,setItems]=useState([]),[search,setSearch]=useState(''),[expanded,setExpanded]=useState(null),[loading,setLoading]=useState(false),[error,setError]=useState('');
  useEffect(()=>{let active=true;setItems([]);setError('');if(!connected)return;setLoading(true);api.history().then(asList).then(d=>{if(active)setItems(d);}).catch(e=>{if(active)setError(e.message);}).finally(()=>{if(active)setLoading(false);});return()=>{active=false;};},[connected]);
  const results=items.filter(item=>(item.question+' '+item.answer).toLowerCase().includes(search.toLowerCase()));
  return <section><Heading title="History" description="Your previous research questions and answers."/>
    {!connected?<AccessGate onConnect={onConnect}/>:<><ErrorNotice message={error}/><div className="search-field history-search"><Search size={18}/><input type="search" aria-label="Search history" placeholder="Search history…" value={search} onChange={e=>setSearch(e.target.value)}/></div>
      {loading?<Loading text="Loading research history…"/>:results.length?<div className="history-list"><div className="history-columns"><span>Question</span><span>Date (server)</span><span>Evidence</span></div>{results.map(item=><article className="history-entry" key={item.id}><button className="history-row" onClick={()=>setExpanded(v=>v===item.id?null:item.id)} aria-expanded={expanded===item.id}><span className="history-question"><MessageSquare size={20}/>{item.question}</span><span className="history-date">{item.created_at||'—'}</span><span className={item.supported?'supported':'unsupported'}>{item.supported?<CheckCircle size={16}/>:<AlertCircle size={16}/>} {item.supported?'Supported':'Insufficient'}</span>{expanded===item.id?<ChevronDown size={17}/>:<ChevronRight size={17}/>}</button>{expanded===item.id&&<div className="history-answer"><p>{item.answer}</p>{item.citation_refs?.map((s,i)=><SourceButton key={s.chunk_id??i} source={s} onNavigate={onNavigate}/>)}</div>}</article>)}</div>:<div className="empty-state"><MessageSquare size={36}/><h3>{search?'No matching results':'No research history'}</h3><button className="btn outline" onClick={()=>onNavigate('research')}>Start research</button></div>}</>}
  </section>;
}
