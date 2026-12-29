import React,{useEffect,useState,useRef,lazy,Suspense} from 'react';
import {KeyRound,LogOut,X,Menu,ArrowRight,LoaderCircle} from 'lucide-react';
import {api,setApiToken,clearApiToken} from './api.js';
import Overview from './Overview.jsx';
import Library from './Library.jsx';
import Research from './Research.jsx';
import History from './History.jsx';
import Settings from './Settings.jsx';
const Graph=lazy(()=>import('./Graph.jsx'));
const pages=[['overview','Overview'],['library','Library'],['graph','Graph'],['research','Research'],['history','History'],['settings','Settings']];
function currentPage(){const p=location.hash.slice(1).split('?')[0];return pages.some(([id])=>id===p)?p:'overview';}
export default function App(){
  const [page,setPage]=useState(currentPage);
  const [connected,setConnected]=useState(false);
  const [modal,setModal]=useState(false);
  const [mobile,setMobile]=useState(false);
  const [token,setToken]=useState('');
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const [requestedDocument,setRequestedDocument]=useState(null);
  const [messages,setMessages]=useState([]);
  const [asking,setAsking]=useState(false);
  const dialog=useRef(null);
  const session=useRef(0);
  useEffect(()=>{const change=()=>{setPage(currentPage());setMobile(false);};window.addEventListener('hashchange',change);return()=>window.removeEventListener('hashchange',change);},[]);
  useEffect(()=>{if(modal&&!dialog.current?.open)dialog.current?.showModal();else if(!modal&&dialog.current?.open)dialog.current.close();},[modal]);
  function navigate(id,documentId=null){if(id==='library')setRequestedDocument(documentId);location.hash=id;setPage(id);setMobile(false);}
  function openConnect(){setError('');setToken('');setModal(true);}
  function closeConnect(){if(busy)return;setModal(false);setToken('');setError('');}
  async function connect(e){
    e.preventDefault();if(!token.trim()||busy)return;
    setBusy(true);setError('');setApiToken(token);
    try{await api.documents();setConnected(true);setToken('');setModal(false);}
    catch(e){clearApiToken();setConnected(false);setError(e.message);}
    finally{setBusy(false);}
  }
  function disconnect(){session.current++;clearApiToken();setConnected(false);setMessages([]);setAsking(false);navigate('overview');}
  async function ask(question){
    if(!connected||asking)return;
    const current=session.current;setAsking(true);
    try{const result=await api.ask(question);if(current===session.current)setMessages(m=>[...m,result]);return result;}
    finally{if(current===session.current)setAsking(false);}
  }
  const props={connected,onConnect:openConnect,onNavigate:navigate};
  let content;
  switch(page){
    case 'library':content=<Library {...props} requestedDocument={requestedDocument}/>;break;
    case 'graph':content=<Suspense fallback={<div className="loading"><LoaderCircle className="spin"/> Loading 3D workspace…</div>}><Graph {...props}/></Suspense>;break;
    case 'research':content=<Research {...props} messages={messages} asking={asking} onAsk={ask} onClear={()=>setMessages([])}/>;break;
    case 'history':content=<History {...props}/>;break;
    case 'settings':content=<Settings {...props} onDisconnect={disconnect}/>;break;
    default:content=<Overview {...props}/>;
  }
  return <div className="shell">
    <header className="topbar">
      <a className="brand" href="#overview" onClick={()=>navigate('overview')} aria-label="IRIS home"><img src="/eagle.png" alt=""/><span>IRIS</span></a>
      <nav className={mobile?'nav open':'nav'} aria-label="Main navigation">
        {pages.map(([id,label])=><button key={id} className={page===id?'nav-link active':'nav-link'} aria-current={page===id?'page':undefined} onClick={()=>navigate(id)}>{label}</button>)}
      </nav>
      <div className="top-actions">
        {connected?<button className="btn quiet compact" onClick={disconnect}><span className="status-dot"/><span className="connection-label">Connected</span><LogOut size={15}/></button>:<button className="btn gold compact" onClick={openConnect}><KeyRound size={15}/> Connect</button>}
        <button className="icon-button mobile-menu" aria-expanded={mobile} aria-label="Toggle navigation" onClick={()=>setMobile(v=>!v)}>{mobile?<X/>:<Menu/>}</button>
      </div>
    </header>
    <main className={'page page-'+page} key={page}>{content}</main>
    <dialog ref={dialog} className="access-dialog" onCancel={e=>{e.preventDefault();closeConnect();}} onClose={()=>setModal(false)}>
      <form onSubmit={connect}>
        <div className="dialog-heading"><h2>Connect to IRIS</h2><button type="button" className="icon-button" onClick={closeConnect} disabled={busy} aria-label="Close"><X/></button></div>
        <p className="muted">Enter your IRIS access token from your local backend configuration.</p>
        <label htmlFor="token">Access token</label>
        <input id="token" type="password" value={token} autoComplete="off" required placeholder="IRIS_API_TOKEN" disabled={busy} onChange={e=>setToken(e.target.value)}/>
        {error&&<p role="alert" className="error">{error}</p>}
        <button className="btn gold full" type="submit" disabled={busy||!token.trim()}>{busy?'Connecting…':'Connect workspace'}<ArrowRight size={17}/></button>
        <p className="small muted">Stored in memory for this session only.</p>
      </form>
    </dialog>
  </div>;
}
