export const RATE = 16000;
export const MAX_WAV = 44 + 2 * RATE * 15;

// Canonical RIFF/PCM output shared with the server-side validator.
export function makeWav(pcm) {
  const bytes = new Uint8Array(44 + pcm.length * 2);
  const view = new DataView(bytes.buffer);
  const tag = (offset, text) => [...text].forEach((c,i)=>view.setUint8(offset+i,c.charCodeAt(0)));
  tag(0,"RIFF"); view.setUint32(4,bytes.length-8,true); tag(8,"WAVE"); tag(12,"fmt ");
  view.setUint32(16,16,true); view.setUint16(20,1,true); view.setUint16(22,1,true);
  view.setUint32(24,RATE,true); view.setUint32(28,RATE*2,true);
  view.setUint16(32,2,true); view.setUint16(34,16,true); tag(36,"data");
  view.setUint32(40,pcm.length*2,true);
  pcm.forEach((v,i)=>view.setInt16(44+2*i,Math.round(Math.max(-1,Math.min(1,v))*(v<0?32768:32767)),true));
  return bytes;
}

export function validateWav(bytes) {
  const fail = message => {throw new Error(message);};
  if (bytes.length > MAX_WAV || bytes.length < 44+RATE*2 || (bytes.length-44)%2)
    fail("Use um trecho entre 1 e 15 segundos.");
  const v = new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
  const chars = i => String.fromCharCode(...bytes.subarray(i,i+4));
  if (chars(0)!=="RIFF" || chars(8)!=="WAVE" || chars(12)!=="fmt " || chars(36)!=="data" ||
      v.getUint32(4,true)!==bytes.length-8 || v.getUint32(16,true)!==16 ||
      v.getUint16(20,true)!==1 || v.getUint16(22,true)!==1 || v.getUint32(24,true)!==RATE ||
      v.getUint32(28,true)!==2*RATE || v.getUint16(32,true)!==2 || v.getUint16(34,true)!==16 ||
      v.getUint32(40,true)!==bytes.length-44) fail("Formato inválido. Envie WAV PCM mono de 16 bits a 16 kHz.");
  let active = 0;
  for (let i=44;i<bytes.length;i+=2) if (Math.abs(v.getInt16(i,true))>100) active++;
  if (active < RATE*0.12) fail("O trecho está silencioso. Aproxime o microfone e tente novamente.");
}

export async function prepare(blob) {
  const ctx = new OfflineAudioContext(1,1,RATE);
  let decoded;
  try { decoded = await ctx.decodeAudioData(await blob.arrayBuffer()); }
  catch { throw new Error("Não conseguimos ler esse formato. Grave um trecho ou escolha um WAV."); }
  if (decoded.duration < 1) throw new Error("Grave pelo menos um segundo.");
  // Web Audio resamples to the rendering context rate and mixes all input channels to mono.
  const length = Math.min(15*RATE,Math.floor(decoded.duration*RATE));
  const render = new OfflineAudioContext(1,length,RATE);
  const input = render.createBufferSource();
  input.buffer = decoded; input.connect(render.destination); input.start();
  const rendered = await render.startRendering();
  const pcm = rendered.getChannelData(0);
  const bytes = makeWav(pcm);
  validateWav(bytes);
  const low = Float32Array.from({length:Math.floor(pcm.length/2)},(_,i)=>(pcm[i*2]+pcm[i*2+1])/2);
  return {wav:new Blob([bytes],{type:"audio/wav"}), low};
}
