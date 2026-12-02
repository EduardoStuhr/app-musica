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

export const fold = value => String(value ?? "").normalize("NFD").replace(/\p{M}/gu, "")
  .toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
const common = new Set("de da do das dos e a o os as que the of in is to i you me my la le les uma um musica music song banda grupo tradicional".split(" "));
const terms = text => fold(text).split(" ").filter(t => t.length > 1 && !common.has(t));
export const useful = query => terms(query).some(t => t.length >= 3);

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

// Combine spelling and ordered windows; stop words can disappear from a remembered line.
export function phraseScore(query, options) {
  const key = terms(query);
  if (!useful(query) || !key.length) return 0;
  let best = 0;
  for (const option of options) {
    const words = terms(option);
    for (let start = 0; start < words.length; start++) {
      for (let n = Math.max(1,key.length-2); n <= key.length+2 && start+n <= words.length; n++) {
        const window = words.slice(start,start+n);
        const remaining = [...window];
        let sum = 0;
        for (const word of key) {
          const match = remaining.map(t => similarity(word,t));
          const value = Math.max(0,...match);
          if (value >= (word.length <= 3 ? 1 : 0.72)) {
            sum += value;
            remaining.splice(match.indexOf(value),1);
          }
        }
        const coverage = sum/key.length;
        if (coverage < 0.67) continue;
        best = Math.max(best, 0.6*coverage + 0.4*similarity(key.join(" "),window.join(" ")));
      }
    }
  }
  return best;
}

export function contextHint(context, tags) {
  return terms(context).some(t => t.length >= 3 && tags.some(tag => terms(tag).includes(t)));
}

export function rank(catalog, notes, words, context) {
  const results = [];
  for (const song of catalog) {
    const signals = [];
    const textScore = phraseScore(words,[song.title,song.artist,...(song.aliases || []),...song.phrases]);
    const melody = distance(notes,song.notes);
    const hint = contextHint(context,[...song.tags,song.artist]);
    if (textScore >= 0.79) signals.push("Palavras");
    if (melody <= 0.85) signals.push("Melodia");
    if (!signals.length && (words.trim() || notes.length || !hint)) continue;
    if (hint) signals.push("Contexto");
    const score = (signals.includes("Palavras") ? textScore : 0) +
      (signals.includes("Melodia") ? 1 - melody/3 : 0) + (hint ? 0.12 : 0);
    results.push({id:song.id,title:song.title,artist:song.artist,source:"Demonstração local",signals,score});
  }
  return results.sort((a,b)=>b.score-a.score);
}
