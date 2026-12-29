import React,{useState,useEffect,lazy,Suspense} from 'react';
import {Upload,Network,FileText,Box,Link2,ArrowUpRight} from 'lucide-react';
import {api,asList} from './api.js';
const Sculpture=lazy(()=>import('./Scene3D.jsx'));
export default function Overview({connected,onNavigate}){
  const [stats,setStats]=useState(null);
  const [warning,setWarning]=useState('');
  useEffect(()=>{let active=true;setStats(null);setWarning('');if(!connected)return;Promise.allSettled([api.documents().then(asList),api.graph()]).then(([d,g])=>{if(!active)return;setStats({documents:d.status==='fulfilled'?d.value.length:null,entities:g.status==='fulfilled'?g.value.node_count??g.value.nodes?.length:null,relationships:g.status==='fulfilled'?g.value.edge_count??g.value.edges?.length:null});if(d.status==='rejected'||g.status==='rejected')setWarning('Some workspace data is unavailable.');});return()=>{active=false;};},[connected]);
  return <section className="overview">
    <div className="hero">
      <div className="hero-copy">
        <p className="eyebrow">Research intelligence</p>
        <h1>Knowledge,<br/>connected<span>.</span></h1>
        <p className="hero-description">Transform documents into connected knowledge. Explore relationships and uncover insights through evidence-based AI research.</p>
        <div className="hero-actions"><button className="btn gold" onClick={()=>onNavigate('library')}><Upload size={18}/> Upload document</button><button className="btn outline" onClick={()=>onNavigate('graph')}><Network size={18}/> Explore graph <ArrowUpRight size={16}/></button></div>
      </div>
      <div className="hero-art"><Suspense fallback={<div className="art-fallback"/>}><Sculpture hero/></Suspense></div>
    </div>
    <div className="metrics">{[[FileText,'Documents',stats?.documents],[Box,'Entities in view',stats?.entities],[Link2,'Relationships in view',stats?.relationships]].map(([Icon,label,value])=><div className="metric" key={label}><Icon size={30} strokeWidth={1.3}/><div><strong>{connected?value??'—':'—'}</strong><span>{label}</span></div></div>)}</div>
    {!connected&&<p className="muted small overview-note">Connect IRIS to view your workspace data.</p>}
    {warning&&connected&&<p className="small muted overview-note">{warning}</p>}
  </section>;
}
