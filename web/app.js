import {prepare} from "./audio.mjs";
const el=id=>document.getElementById(id);
const pages=document.documentElement.dataset.host==="pages";
const player=document.querySelector("audio");
const output=el("result");
let sample=null, recording=null, preview=null, prepared=null, identified=null, timer;
let config={};
let busy=false;

async function api(path,options={}) {
  const res=await fetch(path,{...options,signal:AbortSignal.timeout(20000)});
  if (!res.headers.get("content-type")?.includes("application/json")) throw new Error("O serviço de busca está indisponível.");
  const data=await res.json();
  if (!res.ok) throw new Error(typeof data.detail==="string"?data.detail:"Falha temporária na consulta.");
  return data;
}
async function loadConfig() {
  try {
    config=await api("/api/config");
    el("lyrics-status").textContent=config.lyrics_available?"Consulta letras no Musixmatch.":"Busca de palavras disponível nas três músicas de demonstração.";
    el("provider-status").textContent=config.external_available?"Você pode enviar o trecho ao ACRCloud após ouvi-lo.":"Busca por áudio disponível nas três músicas de demonstração.";
    el("external-option").hidden=!config.external_available;
  } catch {el("provider-status").textContent="Não foi possível verificar os serviços externos.";}
}
function selectAudio(blob,message) {
  if(preview) URL.revokeObjectURL(preview);
  sample=blob; prepared=null; identified=null;
  preview=blob?URL.createObjectURL(blob):null;
  if(preview) player.src=preview; else {player.removeAttribute("src");player.load();}
  el("preview").hidden=!blob;
  el("external").disabled=!blob;
  el("external").checked=false;
  el("audio-status").textContent=message;
}
el("file").onchange=event=>{
  const file=event.target.files[0];
  if(!file) return;
  if(file.size>4*1024*1024) selectAudio(null,"Escolha um arquivo de até 4 MB.");
  else selectAudio(file,file.name);
  event.target.value="";
};
el("example").onclick=async()=>{
  if(busy || recording) return;
  busy=true; el("controls").disabled=true; el("example").disabled=true;
  try {
    const res=await fetch("https://upload.wikimedia.org/wikipedia/commons/e/ec/Happy_Birthday_Gerard.ogg",{signal:AbortSignal.timeout(12000)});
    if(!res.ok) throw new Error();
    selectAudio(await res.blob(),"Exemplo carregado. Ouça a gravação e escolha onde buscar.");
    el("preview").scrollIntoView({block:"center"});
  } catch { el("audio-status").textContent="Não foi possível carregar o exemplo do Wikimedia Commons."; }
  finally {busy=false;el("controls").disabled=false;el("example").disabled=false;}
};
el("clear").onclick=()=>selectAudio(null,"Áudio removido.");
el("record").onclick=async()=>{
  if(recording) {if(recording.state==="recording") recording.stop();return;}
  let stream;
  el("record").disabled=true;
  el("submit").disabled=true;
  try {
    stream=await navigator.mediaDevices.getUserMedia({audio:true});
    const recorder=new MediaRecorder(stream);
    recording=recorder;
    const chunks=[];
    recorder.ondataavailable=e=>{if(e.data.size) chunks.push(e.data);};
    recorder.onstop=()=>{
      clearTimeout(timer);
      stream.getTracks().forEach(t=>t.stop());
      selectAudio(new Blob(chunks,{type:recorder.mimeType}),"Trecho pronto. Você pode ouvi-lo antes de buscar.");
      recording=null;
      el("record").textContent="Gravar outro trecho";
      el("submit").disabled=false; el("file").disabled=false;
    };
    recorder.start();
    el("file").disabled=true;
    el("audio-status").textContent="Gravando…";
    el("record").textContent="Concluir gravação";
    timer=setTimeout(()=>{if(recorder.state==="recording") recorder.stop();},15000);
  } catch {
    stream?.getTracks().forEach(t=>t.stop()); recording=null; el("submit").disabled=false;
    el("audio-status").textContent="Microfone indisponível. Confira a permissão ou escolha um arquivo.";
  } finally {el("record").disabled=false;}
};
function node(tag,text) {
  const n=document.createElement(tag); n.textContent=text; return n;
}
function refine() {output.textContent="Acrescente outra pista ou escolha um novo trecho."; el("words").focus();}
function show(songs,messages) {
  output.replaceChildren();
  if(songs.length) {
    output.append(node("h2","Músicas sugeridas"));
    const list=document.createElement("ol");
    for(const song of songs.slice(0,5)) {
      const li=document.createElement("li");
      li.append(node("strong",song.title),node("small",[song.artist,song.album].filter(Boolean).join(" · ")),
        node("small",[song.source,...song.signals].filter(Boolean).join(" · ")));
      for(const link of song.links||[]) {
        const a=node("a",link.label); a.href=link.url; a.target="_blank"; a.rel="noopener noreferrer"; li.append(a);
      }
      const confirm=node("button","É essa");confirm.type="button";
      confirm.onclick=()=>{output.replaceChildren(node("p","Você confirmou "+song.title+"."));};
      li.append(confirm);list.append(li);
    }
    output.append(list);
  } else if(!messages.length) output.append(node("p","Nenhuma correspondência. Tente outro trecho ou acrescente uma pista."));
  else output.append(node("p","Nenhuma candidata nas fontes consultadas."));
  for(const m of messages) output.append(node("p",m));
  const retry=node("button","Tentar outra pista"); retry.type="button";retry.onclick=refine;output.append(retry);
}

// Reserve a place for each independent signal when different sources disagree.
function interleave(groups) {
  const result=[];
  for(let i=0;i<5;i++) for(const group of groups) {
    if(group[i] && result.length<5) result.push(group[i]);
  }
  return result;
}
async function pagesSearch(words,context) {
  const messages=[];
  const {rank,pitches}=await import("./search.mjs");
  const catalogResponse=await fetch("./catalog.json");
  if(!catalogResponse.ok) throw new Error("O catálogo local está indisponível.");
  const catalog=await catalogResponse.json();
  const textCall=words||context?api("/api/search",{method:"POST",headers:{"Content-Type":"application/json"},
    body:JSON.stringify({words,context})}).catch(()=>({warning:"A consulta de letras está indisponível."})):Promise.resolve({});
  const audioCall=async()=>{
    if(!sample) return {remote:[],notes:[]};
    let notes=[];
    try {
      prepared??=await prepare(sample);
      notes=pitches(prepared.low);
      if(!el("external").checked) return {remote:[],notes};
      identified??=(await api("/api/identify",{method:"POST",headers:{"Content-Type":"audio/wav"},body:prepared.wav})).songs;
      if(!identified.length) messages.push("O ACRCloud analisou o trecho e não encontrou uma correspondência.");
      return {remote:identified,notes};
    } catch(e) {messages.push(e.message);return {remote:[],notes};}
  };
  const [text,audio]=await Promise.all([textCall,audioCall()]);
  if(text.warning) messages.push(text.warning);
  const local=rank(catalog,audio.notes,words,context);
  if(!local.length && words && text.lyricsStatus==="unconfigured")
    messages.push("A busca ampliada em letras ainda não está configurada. A demonstração cobre três músicas.");
  const audioHits=[...audio.remote,...local.filter(s=>s.signals.includes("Melodia"))];
  const wordsHits=[...(text.songs||[]),...local.filter(s=>s.signals.includes("Palavras"))];
  if(audioHits.length && wordsHits.length && audioHits[0].title.toLowerCase()!==wordsHits[0].title.toLowerCase())
    messages.push("A letra e o áudio sugerem músicas diferentes. Confira as pistas de cada resultado.");
  return {songs:interleave([audio.remote,text.songs||[],local]),messages};
}
el("search").onsubmit=async event=>{
  event.preventDefault();
  if(busy||recording||el("record").disabled) return;
  const words=el("words").value.trim(), context=el("context").value.trim();
  if(!sample && !words && !context){output.textContent="Acrescente uma pista para começar.";return;}
  busy=true; el("controls").disabled=true; output.textContent=sample?"Processando o trecho…":"Buscando pelas palavras…";
  try {
    if(pages){const {songs,messages}=await pagesSearch(words,context);show(songs,messages);}
    else {
      const query=new URLSearchParams({words,context,external:!!sample && el("external").checked});
      const data=await api("/api/search?"+query,{method:"POST",body:sample});
      show(interleave([data.external.map(s=>({...s,source:"ACRCloud"})),data.local.map(s=>({...s,source:"Demonstração local"}))]),data.warning?[data.warning]:[]);
    }
  } catch(e) {output.textContent=e.message;}
  finally {busy=false; el("controls").disabled=false;}
};
loadConfig();
