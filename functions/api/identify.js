import {identify} from "../../server/acr.mjs";
import {handle,bounded,Failure} from "../../server/common.mjs";
import {validateWav,MAX_WAV} from "../../web/audio.mjs";
export function onRequestPost({request,env}) {
  return handle(async()=>{
    if(request.headers.get("Content-Type")?.split(";")[0]!=="audio/wav") throw new Failure("format","Envie um arquivo WAV.",415);
    const bytes=await bounded(request,MAX_WAV);
    try {validateWav(bytes);} catch(e){throw new Failure("audio",e.message,422);}
    return {songs:await identify(bytes,env)};
  });
}
