// Semitone intervals make the melody comparison independent of the singer's key.
function intervals(notes) {
  const result = [];
  for (let i = 1; i < notes.length; i++) {
    if (notes[i] !== notes[i-1]) result.push(notes[i] - notes[i-1]);
  }
  return result;
}

function distance(query, theme) {
  const notes = intervals(query), target = intervals(theme);
  if (notes.length < 4 || notes.length > 2 * target.length) return Infinity;
  let previous = Array(target.length + 1).fill(0);
  for (const step of notes) {
    const row = [Infinity];
    for (let j = 1; j <= target.length; j++) {
      row[j] = Math.min(previous[j-1] + Math.abs(step - target[j-1]),
        previous[j] + 2.5, row[j-1] + 2.5);
    }
    previous = row;
  }
  return Math.min(...previous.slice(1)) / notes.length;
}

export function pitches(signal) {
  // Input is mono PCM at 8 kHz. Look for the first strong autocorrelation peak.
  const notes = [];
  let last = null, run = 0;
  for (let start = 0; start + 512 <= signal.length; start += 160) {
    let energy = 0;
    for (let k = 0; k < 400; k++) energy += signal[start+k] ** 2;
    let note = null;
    if (energy > 0.012) {
      const corr = new Float64Array(102);
      for (let lag = 5; lag <= 101; lag++) {
        let product = 0, shifted = 0;
        for (let k = 0; k < 400; k += 2) {
          const other = signal[start+k+lag];
          product += signal[start+k] * other;
          shifted += other ** 2;
        }
        corr[lag] = product / Math.sqrt(0.5 * energy * shifted || 1);
      }
      const threshold = Math.max(0.75, 0.90 * Math.max(...corr));
      for (let lag = 6; lag <= 100; lag++) {
        if (corr[lag] >= threshold && corr[lag] > corr[lag-1] && corr[lag] >= corr[lag+1]) {
          note = Math.round(69 + 12 * Math.log2(8000 / lag / 440));
          break;
        }
      }
    }
    run = note === last ? run + 1 : 1;
    if (note !== null && run === 3 && notes.at(-1) !== note) notes.push(note);
    last = note;
  }
  return notes;
}

const fold = value => value.normalize("NFD").replace(/[\u0300-\u036f]/g, "")
  .toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

function similarity(a, b) {
  let prev = Array.from({length:b.length+1}, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++) {
      next[j] = Math.min(prev[j] + 1, next[j-1] + 1, prev[j-1] + Number(a[i-1] !== b[j-1]));
    }
    prev = next;
  }
  return 1 - prev[b.length] / Math.max(a.length, b.length, 1);
}

function phraseScore(query, options) {
  const key = fold(query);
  if (key.length < 3) return 0;
  const size = key.split(" ").length;
  return Math.max(...options.flatMap(option => {
    const words = fold(option).split(" ");
    return words.map((_, i) => similarity(key, words.slice(i, i + size).join(" ")));
  }));
}

export function rank(catalog, notes, words, context) {
  const songs = catalog.map(song => ({title:song.title, artist:song.artist, score:0, signals:[]}));
  const clues = [
    ["Palavras", catalog.map(s => phraseScore(words, [s.title,...s.phrases])), 0.71],
    ["Contexto", catalog.map(s => phraseScore(context, s.tags)), 0.71],
    ["Melodia", catalog.map(s => -distance(notes, s.notes)), -0.85]
  ];
  for (const [label, scores, threshold] of clues) {
    scores.map((value,i) => ({value,i})).filter(item => item.value >= threshold)
      .sort((a,b) => b.value - a.value).forEach(({i}, pos) => {
        songs[i].score += 1 / (61 + pos);
        songs[i].signals.push(label);
      });
  }
  return songs.filter(song => song.score).sort((a,b) => b.score - a.score);
}

export async function readNotes(blob) {
  if (!blob) return [];
  const audio = new OfflineAudioContext(1, 1, 8000);
  let decoded;
  try {
    decoded = await audio.decodeAudioData(await blob.arrayBuffer());
  } catch {
    throw new Error("O navegador não conseguiu ler o áudio. Tente um WAV ou grave pelo microfone.");
  }
  if (decoded.duration < 1) throw new Error("Envie pelo menos um segundo de áudio.");
  const length = Math.min(decoded.length, 15 * 8000);
  const mono = new Float32Array(length);
  for (let c = 0; c < decoded.numberOfChannels; c++) {
    const data = decoded.getChannelData(c);
    for (let i = 0; i < length; i++) mono[i] += data[i] / decoded.numberOfChannels;
  }
  return pitches(mono);
}
