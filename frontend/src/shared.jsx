import React from 'react';
import {KeyRound,LoaderCircle,AlertCircle} from 'lucide-react';
export function Heading({title,description,children}){return <div className="page-heading"><div><h1>{title}</h1>{description&&<p>{description}</p>}</div>{children}</div>;}
export function AccessGate({onConnect}){return <div className="empty-state"><KeyRound size={36}/><h3>Connect your workspace</h3><p>Use your IRIS access token to load private research data.</p><button className="btn gold" onClick={onConnect}>Connect to IRIS</button></div>;}
export function Loading({text='Loading…'}){return <div className="loading" role="status"><LoaderCircle className="spin" size={20}/>{text}</div>;}
export function ErrorNotice({message}){return message?<div className="notice error" role="alert"><AlertCircle size={18}/><span>{message}</span></div>:null;}
export function Notice({message}){return message?<div className="notice success" role="status">{message}</div>:null;}
export function SourceButton({source,onNavigate}){return <button className="source-link" onClick={()=>onNavigate('library',source.document_id)}>{source.filename||('Document #'+source.document_id)} <span>{source.location||''}</span></button>;}
