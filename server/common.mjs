export class Failure extends Error {
  constructor(code,message,status) { super(message); this.code=code; this.status=status; }
}
export function json(data,status=200) {
  return Response.json(data,{status,headers:{"Cache-Control":"no-store"}});
}
export async function handle(action) {
  try { return json(await action()); }
  catch (e) {
    if (e instanceof Failure) return json({code:e.code,detail:e.message},e.status);
    return json({code:"internal",detail:"Falha temporária na busca."},502);
  }
}
export async function bounded(request,max) {
  if (+request.headers.get("content-length")>max) throw new Failure("size","Arquivo ou consulta muito grande.",413);
  const reader = request.body?.getReader(), chunks=[];
  let length=0;
  if (reader) while(true) {
    const {done,value}=await reader.read(); if(done) break;
    length+=value.length;
    if(length>max) { await reader.cancel(); throw new Failure("size","Arquivo ou consulta muito grande.",413); }
    chunks.push(value);
  }
  const bytes=new Uint8Array(length);
  let offset=0;
  for (const chunk of chunks) {bytes.set(chunk,offset);offset+=chunk.length;}
  return bytes;
}

export async function providerJSON(url,init,send=fetch) {
  const signal=AbortSignal.timeout(10000);
  try {
    const res=await send(url,{...init,signal,redirect:"manual"});
    if ([401,403].includes(res.status)) throw new Failure("auth","O provedor recusou a credencial.",502);
    if ([402,429].includes(res.status)) throw new Failure("quota","O limite do provedor foi atingido.",429);
    if (!res.ok) throw new Failure("upstream","Provedor temporariamente indisponível.",502);
    try {return await res.json();} catch(e) {
      if(signal.aborted) throw e;
      throw new Failure("invalid_response","Resposta inválida do provedor.",502);
    }
  } catch(e) {
    if(e instanceof Failure) throw e;
    if(signal.aborted || ["AbortError","TimeoutError"].includes(e.name)) throw new Failure("timeout","O provedor demorou para responder.",504);
    throw new Failure("upstream","Falha ao consultar o provedor.",502);
  }
}
