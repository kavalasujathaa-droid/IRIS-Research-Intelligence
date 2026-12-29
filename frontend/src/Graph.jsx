import React,{useEffect,useRef,useState} from 'react';
import {Search,ZoomIn,ZoomOut,Maximize,RotateCcw,Network,Pencil,ArrowUpRight} from 'lucide-react';
import {api} from './api.js';
import {Heading,AccessGate,Loading,ErrorNotice,Notice} from './shared.jsx';
import Scene3D from './Scene3D.jsx';
export default function Graph({connected,onConnect,onNavigate}){
  const [data,setData]=useState(null),[search,setSearch]=useState(''),[query,setQuery]=useState('');
  const [selected,setSelected]=useState(null),[edgeId,setEdgeId]=useState(null),[loading,setLoading]=useState(false);
  const [label,setLabel]=useState(''),[type,setType]=useState(''),[error,setError]=useState(''),[notice,setNotice]=useState(''),[busy,setBusy]=useState(false),[revision,setRevision]=useState(0);
  const controls=useRef(null);
  useEffect(()=>{let active=true;setData(null);setSelected(null);setEdgeId(null);setError('');if(!connected)return;setLoading(true);api.graph(query).then(result=>{if(active){if(!Array.isArray(result.nodes)||!Array.isArray(result.edges))throw new Error('Invalid graph response.');setData(result);setSelected(result.nodes[0]?.id??null);}}).catch(e=>{if(active)setError(e.message);}).finally(()=>{if(active)setLoading(false);});return()=>{active=false;};},[connected,query,revision]);
  const node=data?.nodes.find(n=>n.id===selected),edge=data?.edges.find(e=>e.id===edgeId);
  useEffect(()=>{if(edge){setLabel(edge.label||edge.kind||'');setType('');}else{setLabel(node?.label||'');setType(node?.type||'');}},[node,edge]);
  function choose(id){setSelected(id);setEdgeId(null);setNotice('');}
  async function save(e){e.preventDefault();if(busy||!label.trim()||(!edge&&!type.trim()))return;setBusy(true);setError('');setNotice('');try{if(edge)await api.updateRelationship(edge.source,edge.target,edge.kind||edge.label,label.trim());else await api.updateEntity(node.id,label.trim(),type.trim());setNotice('Graph display updated.');setRevision(v=>v+1);}catch(e){setError(e.message);}finally{setBusy(false);}}
  function runSearch(e){e.preventDefault();setNotice('');if(search.trim()===query)setRevision(v=>v+1);else setQuery(search.trim());}
  const names=new Map((data?.nodes||[]).map(n=>[n.id,n.label||n.id]));
  return <section><Heading title="Graph" description="Explore and edit your knowledge in 3D.">{connected&&<form className="graph-search" onSubmit={runSearch}><div className="search-field"><Search size={17}/><input aria-label="Search graph" placeholder="Search entities…" value={search} onChange={e=>setSearch(e.target.value)}/></div><button className="btn outline" disabled={loading||busy}>Search</button></form>}</Heading>
    {!connected?<AccessGate onConnect={onConnect}/>:<><ErrorNotice message={error}/><Notice message={notice}/>{loading?<Loading text="Loading knowledge graph…"/>:data&&data.nodes.length?<>
      <div className="graph-layout">
        <div className="graph-viewport"><div className="graph-meta"><span>{data.node_count??data.nodes.length} entities</span><span>{data.edge_count??data.edges.length} relationships</span></div><Scene3D data={data} selectedId={selected} onSelect={choose} controlsRef={controls}/><div className="graph-controls"><button className="icon-button" title="Zoom in" aria-label="Zoom in" onClick={()=>controls.current?.zoomIn()}><ZoomIn size={19}/></button><button className="icon-button" title="Zoom out" aria-label="Zoom out" onClick={()=>controls.current?.zoomOut()}><ZoomOut size={19}/></button><button className="icon-button" title="Fit graph" aria-label="Fit graph" onClick={()=>controls.current?.fit()}><Maximize size={18}/></button><button className="icon-button" title="Reset view" aria-label="Reset view" onClick={()=>controls.current?.fit()}><RotateCcw size={18}/></button></div><p className="graph-help">Drag to orbit · Scroll to zoom · Select a node</p></div>
        <aside className="inspector">
          <h3>{edge?'Relationship inspector':'Node inspector'}</h3>
          <label htmlFor="node-select">Entities</label><select id="node-select" value={selected??''} onChange={e=>choose(e.target.value)}>{data.nodes.map(n=><option key={n.id} value={n.id}>{n.label||n.id}</option>)}</select>
          {node&&<div className="inspector-section"><strong>{node.label}</strong><p className="muted small">{node.type}</p>{node.original_label&&node.original_label!==node.label&&<p className="muted small">Original: {node.original_label}</p>}</div>}
          {data.edges.length>0&&<div className="inspector-section"><label htmlFor="edge-select">Relationships</label><select id="edge-select" value={edgeId??''} onChange={e=>{setEdgeId(e.target.value||null);setNotice('');}}><option value="">Select relationship</option>{data.edges.map(e=><option value={e.id} key={e.id}>{names.get(e.source)||e.source} — {e.label} — {names.get(e.target)||e.target}</option>)}</select></div>}
          {(node||edge)&&<form className="inspector-section" onSubmit={save}><h4><Pencil size={14}/> Edit display</h4><label htmlFor="entity-label">Label</label><input id="entity-label" value={label} onChange={e=>setLabel(e.target.value)} required/>{!edge&&<><label htmlFor="entity-type">Type</label><input id="entity-type" value={type} onChange={e=>setType(e.target.value)} required/></>}<button className="btn gold full" disabled={busy||!label.trim()||(!edge&&!type.trim())}>{busy?'Saving…':'Save changes'}</button></form>}
          <div className="inspector-section"><h4>Source documents</h4>{((edge||node)?.source_ids||[]).map(id=><button className="source-link" key={id} onClick={()=>onNavigate('library',id)}>Document #{id}<ArrowUpRight size={15}/></button>)}{!(edge||node)?.source_ids?.length&&<p className="small muted">No source references returned.</p>}</div>
        </aside>
      </div>
    </>:<div className="empty-state"><Network size={42}/><h3>{data?'No matching entities':'Graph unavailable'}</h3><p>{data?'Build a graph from a document or try another search.':'Check the graph service connection.'}</p><button className="btn outline" onClick={()=>onNavigate('library')}>Open library</button></div>}</>}
  </section>;
}
