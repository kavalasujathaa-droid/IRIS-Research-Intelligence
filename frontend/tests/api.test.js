import test from 'node:test';
import assert from 'node:assert/strict';
import {api,setApiToken,clearApiToken,asList,graphProgress,formatSize,ApiError} from '../src/api.js';

test('signed calls use known API routes and Bearer header',async t=>{
  const requests=[];
  t.mock.method(globalThis,'fetch',async(url,options)=>{requests.push([url,options]);return new Response(JSON.stringify({status:'ok'}),{status:200});});
  setApiToken('test-only');
  await api.documents();
  await api.graph('a b');
  await api.buildGraph(1,4);
  await api.indexDocument(1);
  await api.ask('Question');
  await api.updateEntity('iris ai','IRIS','Software');
  await api.updateRelationship('iris ai','knowledge graphs','GENERATES','CREATES');
  await api.history();
  await api.deleteDocument(1);
  for(const [,options] of requests)assert.equal(options.headers.get('Authorization'),'Bearer test-only');
  assert.deepEqual(requests.map(r=>r[0]),['/api/documents','/api/graph?search=a+b','/api/graph/documents/1/build?offset=4','/api/documents/1/index','/api/chat','/api/graph/entities','/api/graph/relationships','/api/chat/history','/api/documents/1']);
  assert.deepEqual(JSON.parse(requests[6][1].body),{source:'iris ai',target:'knowledge graphs',kind:'GENERATES',label:'CREATES'});
  clearApiToken();
  await api.health();
  assert.equal(requests.at(-1)[1].headers.get('Authorization'),null);
});
test('multipart upload leaves boundary to browser',async t=>{
  t.mock.method(globalThis,'fetch',async(url,options)=>{assert.equal(url,'/api/documents');assert.equal(options.method,'POST');assert.equal(options.headers.get('Content-Type'),null);assert.equal(options.body.get('file').name,'test.txt');return Response.json({id:1});});
  await api.uploadDocument(new File(['hello'],'test.txt',{type:'text/plain'}));
});
test('authentication rejection is parsed safely',async t=>{
  t.mock.method(globalThis,'fetch',async()=>Response.json({detail:'secret'}, {status:401}));
  await assert.rejects(()=>api.documents(),e=>e instanceof ApiError&&e.status===401&&!e.message.includes('secret'));
});
test('network failure is explicit',async t=>{
  t.mock.method(globalThis,'fetch',async()=>{throw new Error('socket error');});
  await assert.rejects(()=>api.health(),e=>e.status===0);
});
test('pagination guards non-progressing batch',()=>{
  assert.deepEqual(graphProgress({has_more:true,next_offset:5},0),{complete:false,next:5});
  assert.deepEqual(graphProgress({has_more:false},5),{complete:true,next:0});
  assert.throws(()=>graphProgress({has_more:true,next_offset:5},5),ApiError);
});
test('normalizes lists and formats file sizes',()=>{
  assert.deepEqual(asList([1]),[1]);assert.deepEqual(asList({value:[2]}),[2]);assert.throws(()=>asList({}),ApiError);
  assert.equal(formatSize(2048),'2.0 KB');assert.equal(formatSize(40),'40 B');
});
