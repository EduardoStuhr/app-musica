import test from "node:test";
import assert from "node:assert/strict";
import {createHmac} from "node:crypto";
import catalog from "../catalog.json" with {type:"json"};
import {rank,pitches} from "../pages/search.mjs";
import {makeWav,validateWav,RATE,MAX_WAV} from "../web/audio.mjs";
import {identify,signature} from "../server/acr.mjs";
import {retrieve,order} from "../server/lyrics.mjs";
import {onRequestGet as config} from "../functions/api/config.js";
import {onRequestPost as search} from "../functions/api/search.js";
import {onRequestPost as audio} from "../functions/api/identify.js";

const local=(w,c="")=>rank(catalog,[],w,c).map(s=>s.id);
for(const [query,context,expected] of [
  ["hino alegria","","ode-alegria"],["sonnez matines","","frere-jacques"],["Beethoven","","ode-alegria"],
  ["","música clássica","ode-alegria"],[" FrÈRe   JAQUES!! ","sinos","frere-jacques"],
  ["brila estrelinha","orquestra","estrelinha"],["brother john","","frere-jacques"]]) {
  test("Busca: "+query+" / "+context,()=>assert.equal(local(query,context)[0],expected));
}
for(const w of ["old habits no resting place","oh","a","música","radar de aeroporto","o que","música da banda"]) {
  test("Abstenção: "+w,()=>assert.deepEqual(local(w,""),[]));
}
const env={ACRCLOUD_HOST:"identify-us-west-2.acrcloud.com",ACRCLOUD_ACCESS_KEY:"fixture-id",ACRCLOUD_ACCESS_SECRET:"fixture-secret"};
const wav=makeWav(Float32Array.from({length:RATE*2},(_,i)=>0.4*Math.sin(2*Math.PI*i*440/RATE)));
const reply=data=>async()=>Response.json(data);
const utc="1700000000";
test("Assinatura e multipart",async()=>{
  const expected=createHmac("sha1",env.ACRCLOUD_ACCESS_SECRET)
    .update(["POST","/v1/identify",env.ACRCLOUD_ACCESS_KEY,"audio","1",utc].join("\n")).digest("base64");
  assert.equal(await signature(env.ACRCLOUD_ACCESS_KEY,env.ACRCLOUD_ACCESS_SECRET,utc),expected);
  await identify(wav,env,async(url,{body,method,headers})=>{
    assert.equal(url,"https://identify-us-west-2.acrcloud.com/v1/identify"); assert.equal(method,"POST");
    assert.equal(headers,undefined);
    assert.deepEqual([...body.keys()].sort(),["sample","sample_bytes","access_key","data_type","signature_version","timestamp","signature"].sort());
    for(const [field,value] of Object.entries({timestamp:utc,sample_bytes:String(wav.length),access_key:env.ACRCLOUD_ACCESS_KEY,
      data_type:"audio",signature_version:"1",signature:expected})) assert.equal(body.get(field),value);
    assert.deepEqual(new Uint8Array(await body.get("sample").arrayBuffer()),wav);
    return Response.json({status:{code:1001}});
  },utc);
});
for(const modes of [["music"],["humming"],["music","humming"]]) test("Modalidades "+modes.join("/"),async()=>{
  const metadata=Object.fromEntries(modes.map(mode=>[mode,[{title:"Tema",score:mode==="music"?98:"0.75",acrid:mode,external_ids:{isrc:"test"}}]]));
  const songs=await identify(wav,env,reply({status:{code:0},metadata}));
  assert.deepEqual(songs.map(s=>s.mode).sort(),[...modes].sort());
  for(const s of songs){assert.equal(s.providerScore,metadata[s.mode][0].score);assert.equal(s.id,s.mode);assert.equal(s.artist,"");}
});
test("Status e falhas do ACRCloud",async()=>{
  assert.deepEqual(await identify(wav,env,reply({status:{code:1001}})),[]);
  for(const [code,error] of [[3001,"auth"],[3014,"auth"],[3003,"quota"],[3015,"quota"],[3010,"upstream"],[0,"invalid_response"]])
    await assert.rejects(identify(wav,env,reply({status:{code}})),{code:error});
  for(const [status,code] of [[403,"auth"],[429,"quota"],[500,"upstream"],[200,"invalid_response"]])
    await assert.rejects(identify(wav,env,async()=>new Response("not json",{status})),{code});
  await assert.rejects(identify(wav,env,async()=>{throw new DOMException("","TimeoutError");}),{code:"timeout"});
  await assert.rejects(identify(wav,{...env,ACRCLOUD_HOST:"another.example"}),{code:"unconfigured"});
});
const request=(body,type)=>new Request("https://example.test/api",{method:"POST",body,headers:{"Content-Type":type}});
test("Endpoints: configuração, áudio, tamanho, silêncio e formato",async()=>{
  assert.deepEqual(await config({env:{}}).json(),{external_available:false,lyrics_available:false});
  assert.deepEqual(await config({env}).json(),{external_available:true,lyrics_available:false});
  for(const [body,type,status] of [[wav,"audio/wav",503],[wav,"audio/webm",415],[new Uint8Array(MAX_WAV+1),"audio/wav",413],
    [makeWav(new Float32Array(RATE)),"audio/wav",422],[wav.slice(0,-4),"audio/wav",422]]) {
    assert.equal((await audio({env:{},request:request(body,type)})).status,status);
  }
  assert.doesNotThrow(()=>validateWav(wav));
});
test("Endpoint de palavras preserva fallback e identifica falta de credencial",async()=>{
  const run=data=>search({env:{},request:request(JSON.stringify(data),"application/json")});
  const data=await (await run({words:"hino alegria"})).json();
  assert.equal(data.local[0].id,"ode-alegria");assert.equal(data.lyricsStatus,"unconfigured");
  assert.equal((await run({words:"a".repeat(181)})).status,422);
});
test("Musixmatch: recuperação pelo texto e ordenação independente",async()=>{
  const track={track_id:12,track_name:"Tema",artist_name:"Banda",track_share_url:"https://www.musixmatch.com/lyrics/test"};
  const creds={MUSIXMATCH_API_KEY:"fixture",MUSIXMATCH_COMPARE_TEXT:"1"};
  const result=await retrieve("frase original",creds,async url=>{
    assert.equal(url.searchParams.get("q_lyrics"),"frase original");
    return Response.json({message:{header:{status_code:200},body:{track_list:[{track}]}}});
  });
  const songs=await order(result,"frase original","",creds,reply({message:{header:{status_code:200},body:{lyrics:{lyrics_body:"uma frase original"}}}}));
  assert.equal(songs[0].id,"12");assert.equal(songs[0].signals.length,2);assert.equal(songs[0].links.length,1);
  assert.ok(!JSON.stringify(songs).includes("frase original"));
  await assert.rejects(retrieve("frase","",reply({message:{header:{status_code:402}}})),{code:"quota"});
});
test("Melodia sintética transposta identifica os três temas",()=>{
  for(const s of catalog) {
    const pcm=Float32Array.from({length:2080*s.notes.length},(_,i)=>0.5*Math.sin(2*Math.PI*440*2**((s.notes[Math.floor(i/2080)]+3-69)/12)*(i%2080)/8000));
    assert.equal(rank(catalog,pitches(pcm),"","")[0]?.id,s.id);
  }
});
test("Function de áudio encaminha um WAV válido e distingue cota de nenhum resultado",async t=>{
  const upstream=t.mock.method(globalThis,"fetch",async(url,init)=>{
    assert.equal(init.redirect,"manual");assert.ok(init.body instanceof FormData);
    return Response.json({status:{code:1001}});
  });
  const invoke=()=>audio({request:request(wav,"audio/wav"),env});
  assert.deepEqual(await (await invoke()).json(),{songs:[]});
  upstream.mock.mockImplementation(reply({status:{code:3003}}));
  const res=await invoke();assert.equal(res.status,429);assert.equal((await res.json()).code,"quota");
});
test("Function de letras preserva candidata local quando o provedor falha",async t=>{
  t.mock.method(globalThis,"fetch",async()=>new Response("",{status:503}));
  const res=await search({request:request('{"words":"beethoven"}',"application/json"),env:{MUSIXMATCH_API_KEY:"fixture"}});
  const data=await res.json();assert.equal(data.lyricsStatus,"upstream");assert.equal(data.local[0].id,"ode-alegria");
});
