import {Failure,providerJSON} from "./common.mjs";
export const configured = env => Boolean(/^identify-[a-z0-9-]+\.acrcloud\.com$/.test(env.ACRCLOUD_HOST || "") && env.ACRCLOUD_ACCESS_KEY && env.ACRCLOUD_ACCESS_SECRET);
const path="/v1/identify";
export async function signature(key,secret,stamp) {
  const enc=new TextEncoder();
  const signingKey=await crypto.subtle.importKey("raw",enc.encode(secret),{name:"HMAC",hash:"SHA-1"},false,["sign"]);
  const bytes=await crypto.subtle.sign("HMAC",signingKey,enc.encode(["POST",path,key,"audio","1",stamp].join("\n")));
  return btoa(String.fromCharCode(...new Uint8Array(bytes)));
}
function candidate(row,mode) {
  const meta=row.external_metadata || {};
  const links=[];
  const spotify=meta.spotify?.track?.id, deezer=meta.deezer?.track?.id, youtube=meta.youtube?.vid;
  if (/^[a-zA-Z0-9]{22}$/.test(spotify || "")) links.push({label:"Spotify",url:"https://open.spotify.com/track/"+spotify});
  if (/^\d+$/.test(deezer || "")) links.push({label:"Deezer",url:"https://www.deezer.com/track/"+deezer});
  if (/^[\w-]{11}$/.test(youtube || "")) links.push({label:"YouTube",url:"https://www.youtube.com/watch?v="+youtube});
  return {id:row.acrid??null,externalIds:row.external_ids??{},platformIds:{spotify,deezer,youtube},
    title:row.title,artist:(row.artists||[]).map(a=>a.name).filter(Boolean).join(", "),
    album:row.album?.name,source:"ACRCloud",mode,providerScore:row.score??null,
    signals:[mode==="humming"?"Melodia cantada":"Gravação"],links};
}
export async function identify(bytes,env,send=fetch,stamp=String(Math.floor(Date.now()/1000))) {
  if (!configured(env)) throw new Failure("unconfigured","ACRCloud ainda não configurado.",503);
  const form=new FormData();
  form.set("sample",new Blob([bytes],{type:"audio/wav"}),"trecho.wav");
  for (const [key,value] of Object.entries({sample_bytes:String(bytes.length),access_key:env.ACRCLOUD_ACCESS_KEY,
    data_type:"audio",signature_version:"1",timestamp:stamp,signature:await signature(env.ACRCLOUD_ACCESS_KEY,env.ACRCLOUD_ACCESS_SECRET,stamp)})) form.set(key,value);
  const data=await providerJSON("https://"+env.ACRCLOUD_HOST+path,{method:"POST",body:form},send);
  const code=data?.status?.code;
  if(code===1001) return [];
  if([3001,3014].includes(code)) throw new Failure("auth","A chave ou a assinatura foi recusada.",502);
  if([3003,3015].includes(code)) throw new Failure("quota","A cota ou o limite de consultas do ACRCloud foi atingido.",429);
  if(!Number.isInteger(code) || (code===0 && !["music","humming"].some(m=>Array.isArray(data.metadata?.[m]))))
    throw new Failure("invalid_response","Resposta inválida do ACRCloud.",502);
  if(code!==0) throw new Failure("upstream","O ACRCloud não conseguiu analisar o trecho.",502);
  const groups=["humming","music"].map(mode=>(data.metadata[mode]||[]).filter(r=>r?.title).map(r=>candidate(r,mode)));
  // Alternate provider-ordered lists so both modalities survive the five-result limit.
  return Array.from({length:5},(_,i)=>groups.map(g=>g[i]).filter(Boolean)).flat().slice(0,5);
}
