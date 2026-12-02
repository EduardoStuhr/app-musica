import {handle,bounded,Failure} from "../../server/common.mjs";
import {retrieve,order} from "../../server/lyrics.mjs";
import {useful,rank} from "../../pages/search.mjs";
import catalog from "../../catalog.json" with {type:"json"};
export function onRequestPost({request,env}) {
  return handle(async()=>{
    const bytes=await bounded(request,4096);
    let input;
    try {input=JSON.parse(new TextDecoder().decode(bytes));} catch {throw new Failure("query","Consulta inválida.",400);}
    const {words="",context=""}=input || {};
    if ([words,context].some(x=>typeof x!=="string" || x.length>180) || !(words.trim()||context.trim()))
      throw new Failure("query","Digite uma pista com até 180 caracteres.",422);
    const local=rank(catalog,[],words,context);
    if(!useful(words) || !env.MUSIXMATCH_API_KEY) return {local,songs:[],lyricsStatus:env.MUSIXMATCH_API_KEY?"skipped":"unconfigured"};
    try {
      const tracks=await retrieve(words,env);
      return {local,songs:await order(tracks,words,context,env),lyricsStatus:"ok"};
    } catch(e) {
      if(!(e instanceof Failure)) throw e;
      return {local,songs:[],lyricsStatus:e.code,warning:e.message};
    }
  });
}
