import {readFile} from "node:fs/promises";
import cases from "./cases.json" with {type:"json"};
import catalog from "../catalog.json" with {type:"json"};
import {rank} from "../pages/search.mjs";
const scope=process.argv[2]||"local", base=process.argv[3];
if(scope!=="local" && !base) throw new Error("Informe a URL da implantação para a consulta externa.");
const results=[];
for(const c of cases.filter(c=>c.scope===scope)) {
  let songs, body;
  if(c.audio) body=await readFile(c.audio);
  const start=performance.now();
  if(scope==="local") songs=rank(catalog,[],c.words,c.context||"");
  else {
    const res=await fetch(new URL(c.audio?"/api/identify":"/api/search",base),{method:"POST",
      headers:{"Content-Type":c.audio?"audio/wav":"application/json"},body:body||JSON.stringify({words:c.words,context:c.context})});
    const data=await res.json();
    if(!res.ok || (c.scope==="lyrics" && data.lyricsStatus!=="ok")) throw new Error(data.code||data.lyricsStatus||res.status);
    songs=data.songs;
  }
  const position=songs.findIndex(s=>s.title.toLowerCase()===c.expected?.toLowerCase() &&
    (!c.artist || s.artist?.toLowerCase()===c.artist.toLowerCase()) && (!c.audio||s.mode===c.scope))+1;
  results.push({input:c.words||c.audio||c.context,expected:c.expected,position,fp:!c.expected&&songs.length>0,ms:Math.round(performance.now()-start)});
}
const positives=results.filter(r=>r.expected);
console.log(JSON.stringify({results,positives:positives.length,top1:positives.filter(r=>r.position===1).length,
  top3:positives.filter(r=>r.position>0 && r.position<=3).length,negativeCases:results.length-positives.length,
  falsePositives:results.filter(r=>r.fp).length},null,2));
