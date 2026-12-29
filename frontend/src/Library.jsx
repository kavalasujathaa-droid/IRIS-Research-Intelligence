import React,{useEffect,useRef,useState} from 'react';
import {Upload,Search,FileText,Network,Layers,Trash2} from 'lucide-react';
import {api,asList,formatSize,graphProgress} from './api.js';
import {Heading,AccessGate,ErrorNotice,Notice,Loading} from './shared.jsx';
export default function Library({connected,onConnect,requestedDocument}){
  const fileInput=useRef(null);
  const [docs,setDocs]=useState([]),[selected,setSelected]=useState(null),[detail,setDetail]=useState(null);
  const [search,setSearch]=useState(''),[loading,setLoading]=useState(false),[previewLoading,setPreviewLoading]=useState(false);
  const [busy,setBusy]=useState(''),[error,setError]=useState(''),[notice,setNotice]=useState('');
  const [offsets,setOffsets]=useState({}),[pending,setPending]=useState({});
  const previewGeneration=useRef(0);
  const operationGeneration = useRef(0);
  useEffect(() => {
      return () => { operationGeneration.current++; };
  }, [connected]);

  const choose=(items,id)=>items.find(d=>String(d.id)===String(id))?.id??items[0]?.id??null;
  useEffect(()=>{let active=true;setDocs([]);setSelected(null);setDetail(null);setError('');setNotice('');setOffsets({});setPending({});if(!connected){setLoading(false);return;}setLoading(true);api.documents().then(asList).then(items=>{if(active){setDocs(items);setSelected(choose(items,requestedDocument));}}).catch(e=>{if(active)setError(e.message);}).finally(()=>{if(active)setLoading(false);});return()=>{active=false;};},[connected,requestedDocument]);
  useEffect(()=>{const generation=++previewGeneration.current;setDetail(null);setPreviewLoading(false);if(!connected||selected==null)return;setPreviewLoading(true);api.getDocument(selected).then(d=>{if(generation===previewGeneration.current)setDetail(d);}).catch(e=>{if(generation===previewGeneration.current)setError(e.message);}).finally(()=>{if(generation===previewGeneration.current)setPreviewLoading(false);});return()=>{previewGeneration.current++;};},[connected,selected]);
  async function refresh(preferred){const items=asList(await api.documents());setDocs(items);setSelected(choose(items,preferred));}
  async function action(name,fn){if(busy)return;setBusy(name);setNotice('');setError('');try{await fn();}catch(e){setError(e.message);}finally{setBusy('');}}
  function upload(e){const file=e.target.files?.[0];e.target.value='';if(!file)return;if(!/\.(txt|pdf|docx)$/i.test(file.name)){setError('Choose a TXT, PDF or DOCX file.');return;}action('upload',async()=>{const r=await api.uploadDocument(file);await refresh(r.id);setNotice('Document uploaded. Build its graph and index it to begin research.');});}
  function build() {
    if (!detail || detail.id !== selected) return;
    const id = detail.id;
    const generation = operationGeneration.current;
    let offset = offsets[id] || 0;

    action('graph', async () => {
      setNotice('Building knowledge graph...');
      while (generation === operationGeneration.current) {
        const result = await api.buildGraph(id, offset);
        if (generation !== operationGeneration.current) return;
        const progress = graphProgress(result, offset);
        setOffsets(p => ({...p, [id]: progress.next}));

        if (progress.complete) {
          setNotice('Knowledge graph completed.');
          await refresh(id);
          return;
        }

        offset = progress.next;
        setNotice(`${offset}/${result.total_chunks} chunks processed.`);
      }
    });
  }
  function index() {
    if (!detail || detail.id !== selected) return;
    const id = detail.id;
    const generation = operationGeneration.current;
    const total = detail.chunks?.length || 0;

    action('index', async () => {
      let previous = Infinity;
      setNotice('Indexing document...');

      while (generation === operationGeneration.current) {
        const result = await api.indexDocument(id);
        if (generation !== operationGeneration.current) return;

        const remaining = Number(result.remaining);

        if (!Number.isInteger(remaining) || remaining < 0) {
          throw new Error('Invalid indexing result.');
        }

        setPending(p => ({...p, [id]: !result.complete}));

        if (result.complete && remaining === 0) {
          setNotice('Document indexing completed.');
          await refresh(id);
          return;
        }

        if (remaining >= previous || Number(result.indexed) <= 0) {
          throw new Error('Indexing stopped without progress.');
        }

        previous = remaining;
        setNotice(`${total - remaining}/${total} chunks indexed.`);
      }
    });
  }
  function remove(){if(!detail||detail.id!==selected||!window.confirm('Delete "'+detail.filename+'" and its associated graph data?'))return;const id=detail.id;action('delete',async()=>{const result=await api.deleteDocument(id);setDetail(null);setSelected(null);setOffsets(p=>({...p,[id]:0}));setPending(p=>({...p,[id]:false}));await refresh(null);setNotice(result?.graph_cleanup==='completed'?'Document and graph data deleted.':'Document deleted.');});}
  const subset=docs.filter(d=>String(d.filename).toLowerCase().includes(search.toLowerCase()));
  return <section>
    <Heading title="Library" description="Your research documents.">{connected&&<><input className="file-input" ref={fileInput} type="file" accept=".txt,.pdf,.docx" onChange={upload}/><button className="btn gold" disabled={!!busy||loading} onClick={()=>fileInput.current?.click()}><Upload size={18}/>{busy==='upload'?'Uploading…':'Upload document'}</button></>}</Heading>
    {!connected?<AccessGate onConnect={onConnect}/>:<>
      <ErrorNotice message={error}/><Notice message={notice}/>
      <div className="library-layout">
        <aside className="document-list">
          <div className="search-field"><Search size={17}/><input type="search" aria-label="Search documents" placeholder="Search documents…" value={search} onChange={e=>setSearch(e.target.value)}/></div>
          {loading?<Loading text="Loading documents…"/>:subset.length?subset.map(d=><button className={'document-row '+(d.id===selected?'selected':'')} key={d.id} disabled={!!busy} onClick={()=>{setSelected(d.id);setError('');}}><FileText size={22}/><span><strong>{d.filename}</strong><small>{formatSize(d.size_bytes)} · {d.chunk_count??'—'} chunks</small></span></button>):<p className="muted small">{search?'No matching documents.':'No documents uploaded yet.'}</p>}
        </aside>
        <article className="paper">
          {previewLoading?<Loading text="Loading document…"/>:detail&&detail.id===selected?<><header className="paper-header"><h2>{detail.filename}</h2><p>{formatSize(detail.size_bytes)} · {detail.chunks?.length??0} chunks</p></header><div className="paper-content">{(detail.chunks??[]).map(c=><div className="document-chunk" key={c.id}><small>{c.location} · offset {c.char_offset??0}</small><p>{c.text}</p></div>)}{!detail.chunks?.length&&<p>No extracted text available.</p>}</div><footer className="paper-actions"><button className="btn green" disabled={!!busy} onClick={build}><Network size={16}/>{busy==='graph'?'Building…':offsets[detail.id]?'Continue graph':'Build graph'}</button><button className="btn blue" disabled={!!busy} onClick={index}><Layers size={16}/>{busy==='index'?'Indexing…':pending[detail.id]?'Continue indexing':'Index document'}</button><button className="btn paper-delete" disabled={!!busy} onClick={remove}><Trash2 size={16}/>{busy==='delete'?'Deleting…':'Delete'}</button></footer></>:<div className="paper-empty"><FileText size={44} strokeWidth={1}/><p>Select or upload a document.</p></div>}
        </article>
      </div>
    </>}
  </section>;
}
