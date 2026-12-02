const el = id => document.getElementById(id);
const player = document.querySelector("audio");
let sample = null;
let recording = null;
let previewUrl = null;
let timer;

function selectAudio(blob, label) {
  if (previewUrl) URL.revokeObjectURL(previewUrl);
  sample = blob;
  previewUrl = blob ? URL.createObjectURL(blob) : null;
  if (previewUrl) player.src = previewUrl;
  else player.removeAttribute("src");
  el("preview").hidden = !sample;
  el("external").checked = false;
  el("external").disabled = !sample;
  el("audio-status").textContent = label;
}

el("file").onchange = event => {
  const file = event.target.files[0];
  if (!file) return;
  if (file.size > 4 * 1024 * 1024) selectAudio(null, "Escolha um arquivo de até 4 MB.");
  else selectAudio(file, file.name);
  event.target.value = "";
};
el("clear").onclick = () => selectAudio(null, "");

el("record").onclick = async () => {
  if (recording) {
    if (recording.state === "recording") recording.stop();
    return;
  }
  let stream;
  el("record").disabled = true;
  try {
    stream = await navigator.mediaDevices.getUserMedia({audio: true});
    recording = new MediaRecorder(stream);
    const chunks = [];
    recording.ondataavailable = event => { if (event.data.size) chunks.push(event.data); };
    recording.onstop = () => {
      clearTimeout(timer);
      stream.getTracks().forEach(track => track.stop());
      selectAudio(new Blob(chunks, {type: recording.mimeType}), "Trecho pronto para ouvir e buscar.");
      recording = null;
      el("record").textContent = "Gravar outro trecho";
      el("submit").disabled = false;
      el("file").disabled = false;
    };
    recording.start();
    el("submit").disabled = true;
    el("file").disabled = true;
    el("audio-status").textContent = "Gravando…";
    el("record").textContent = "Concluir gravação";
    timer = setTimeout(() => { if (recording?.state === "recording") recording.stop(); }, 15000);
  } catch {
    stream?.getTracks().forEach(track => track.stop());
    recording = null;
    el("audio-status").textContent = "Microfone indisponível. Você pode escolher um arquivo ou digitar uma pista.";
  } finally {
    el("record").disabled = false;
  }
};

const onPages = document.documentElement.dataset.host === "pages";
if (!onPages) fetch("/api/config").then(response => response.json()).then(config => {
  el("external-option").hidden = !config.external_available;
  el("external").disabled = !sample;
}).catch(() => {});

function showCandidates(title, songs) {
  if (!songs.length) return;
  const heading = document.createElement("h2");
  heading.textContent = title;
  const list = document.createElement("ol");
  for (const song of songs) {
    const item = document.createElement("li");
    item.textContent = song.title;
    const detail = document.createElement("small");
    detail.textContent = [song.artist, ...song.signals].filter(Boolean).join(" · ");
    item.append(detail);
    list.append(item);
  }
  el("result").append(heading, list);
}

let catalog;
async function searchMusic(words, context) {
  if (onPages) {
    const {rank, readNotes} = await import("./search.mjs");
    if (!catalog) {
      const response = await fetch("./catalog.json");
      if (!response.ok) throw new Error("Não foi possível carregar o catálogo.");
      catalog = await response.json();
    }
    return {local: rank(catalog, await readNotes(sample), words, context), external: []};
  }
  const query = new URLSearchParams({words, context, external: !!sample && el("external").checked});
  const response = await fetch("/api/search?" + query, {method:"POST", body:sample});
  const data = await response.json();
  if (!response.ok) throw new Error(typeof data.detail === "string" ? data.detail : "Verifique as pistas.");
  return data;
}

el("search").onsubmit = async event => {
  event.preventDefault();
  if (recording || el("record").disabled) return;
  const output = el("result");
  const words = el("words").value.trim();
  const context = el("context").value.trim();
  if (!sample && !words && !context) {
    output.textContent = "Acrescente uma pista para começar.";
    return;
  }
  el("controls").disabled = true;
  output.textContent = "Buscando…";
  try {
    const data = await searchMusic(words, context);
    output.replaceChildren();
    showCandidates("No catálogo local", data.local);
    showCandidates("No ACRCloud", data.external);
    if (!output.children.length) output.textContent = "Nenhuma correspondência. Tente outra parte da melodia ou acrescente uma pista.";
    if (data.warning) {
      const warning = document.createElement("p");
      warning.textContent = data.warning;
      output.append(warning);
    }
  } catch (error) {
    output.textContent = error.message || "Ocorreu um erro na busca.";
  } finally {
    el("controls").disabled = false;
  }
};
