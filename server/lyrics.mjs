import {providerJSON,Failure} from "./common.mjs";
import {contextHint,phraseScore} from "../pages/search.mjs";

async function call(method,params,env,send) {
  const url=new URL("https://api.musixmatch.com/ws/1.1/"+method);
  url.search=new URLSearchParams({...params,apikey:env.MUSIXMATCH_API_KEY,format:"json"});
  const {message}=await providerJSON(url,{method:"GET"},send);
  const status=message?.header?.status_code;
  if([401,403].includes(status)) throw new Failure("auth","Acesso ao Musixmatch recusado.",502);
  if([402,429].includes(status)) throw new Failure("quota","A cota do Musixmatch foi atingida.",429);
  if(status!==200) throw new Failure("upstream","Busca de letras temporariamente indisponível.",502);
  return message.body;
}
export async function retrieve(words,env,send=fetch) {
  const body=await call("track.search",{q_lyrics:words,page_size:"8",page:"1",f_has_lyrics:"1"},env,send);
  if(!Array.isArray(body?.track_list)) throw new Failure("invalid_response","Resposta de letras inválida.",502);
  return body.track_list.map(x=>x.track).filter(t=>t?.track_id && t.track_name);
}
export async function order(tracks,words,context,env,send=fetch) {
  const result=await Promise.all(tracks.map(async(t,i)=>{
    const genres=(t.primary_genres?.music_genre_list||[]).map(g=>g.music_genre?.music_genre_name);
    const hint=contextHint(context,[t.artist_name,...genres]);
    const signals=["Trecho pesquisado no Musixmatch"];
    let score=1/(i+2);
    // Only enable with contractual permission to process lyric text. Never return or persist it.
    if(env.MUSIXMATCH_COMPARE_TEXT==="1" && i<3) {
      const body=await call("track.lyrics.get",{track_id:String(t.track_id)},env,send);
      const lyrics=body?.lyrics;
      if(lyrics?.lyrics_body && !Number(lyrics.restricted)) {
        const lines=lyrics.lyrics_body.split(/\r?\n/).filter(Boolean).slice(0,160);
        const windows=lines.map((line,k)=>[line,lines[k+1]].filter(Boolean).join(" "));
        const match=phraseScore(words,windows);
        score+=match;
        if(match>=0.79) signals.push("Palavras comparadas com a letra");
      }
    }
    if(hint){score+=0.18;signals.push("Contexto");}
    const links=[];
    try { const u=new URL(t.track_share_url); if(u.protocol==="https:" && ["www.musixmatch.com","musixmatch.com"].includes(u.hostname)) links.push({label:"Musixmatch",url:u.href}); } catch {}
    return {id:String(t.track_id),externalIds:{commontrack:t.commontrack_id,isrc:t.track_isrc},title:t.track_name,
      artist:t.artist_name,album:t.album_name,source:"Musixmatch",signals,links,score};
  }));
  return result.sort((a,b)=>b.score-a.score).slice(0,5);
}
