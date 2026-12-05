// Il motore delle build, in JavaScript: la copia esatta di app/ia/motore.py (regole, contorno, riempimento).
// Le due versioni devono dare le stesse build: prova.html le confronta coi casi di prove.js.
"use strict";

const Motore = (() => {
  const USI = ["gioco_1080", "gioco_1440", "gioco_4k", "streaming", "ufficio", "foto_video", "rendering", "ia_locale"];
  const DDR_DA_SOCKET = { AM4: [4], AM5: [5], LGA1851: [5], LGA1700: [4, 5] };
  const RAM_GB = { 4: [16, 32, 64], 5: [16, 32, 48, 64] };
  const SSD_GB = [500, 1000, 2000, 4000];
  const CASE_PER_FORMATO = {
    "ATX": ["ATX Mid Tower"],
    "Micro ATX": ["ATX Mid Tower", "MicroATX Mini Tower", "MicroATX Mid Tower"],
    "Mini ITX": ["ATX Mid Tower", "MicroATX Mini Tower", "MicroATX Mid Tower", "Mini ITX Tower"],
  };
  const RECENTI = ["AM5", "LGA1851"];
  const EFFICIENZA = { bronze: 1, gold: 2, platinum: 3, titanium: 4 };
  const GPU_PER_RISOLUZIONE = { gioco_1080: 2.0, gioco_1440: 1.5, gioco_4k: 0.9 };
  const regole = { MARGINE_ALIMENTATORE: 1.4, ALTRO_W: 80, FASCE: [900, 1600, 2800], FPS_PROCESSORE: 25.0, GPU_ALTRI_USI: 1.5 };

  function primo(lista, prova) {
    for (const x of lista) if (prova(x)) return x;
    return null;
  }

  function variantiGpu(pezzi, marca) {
    const viste = new Set(), tenute = [];
    for (const g of pezzi.scheda_video) {
      const k = g.chip + "|" + g.gb;
      if (viste.has(k) || (marca !== "qualsiasi" && g.marca !== marca)) continue;
      viste.add(k);
      tenute.push(g);
    }
    return tenute;
  }

  function fascia(r) {
    const b = r.budget / (r.unita || 1);
    return regole.FASCE.filter(f => b >= f).length;
  }

  // I watt veri del processore sotto carico (come watt_processore in motore.py, dove ci sono le fonti).
  function wattProcessore(cpu) {
    if (cpu.marca === "AMD") return cpu.tdp * 1.35;
    if (cpu.tdp >= 125) return cpu.core >= 16 ? 250 : 181;
    if (cpu.core >= 16) return cpu.socket === "LGA1851" ? 182 : 219;
    if (cpu.core >= 10) return 150;
    return cpu.tdp * 1.8;
  }

  function livelloDissipatore(cpu) {
    const w = wattProcessore(cpu);
    return w <= 120 ? 1 : (w <= 200 ? 2 : 3);
  }

  function wattMinimi(cpu, gpu) {
    return (wattProcessore(cpu) + (gpu ? gpu.consumo : 0) + regole.ALTRO_W) * regole.MARGINE_ALIMENTATORE;
  }

  function efficienza(x) {
    return EFFICIENZA[x.efficienza] || 0;
  }

  function staNelCase(kase, dissi, gpu, mb, piccolo) {
    if (piccolo) {
      if (kase.tipo !== "Mini ITX Tower") return false;
    } else if (!CASE_PER_FORMATO[mb.formato].includes(kase.tipo)) return false;
    let gpuMax = kase.gpu_max_mm;
    if (dissi.tipo === "aria") {
      if (dissi.altezza_mm > kase.dissipatore_max_mm) return false;
    } else if (dissi.mm <= kase.radiatore_sopra_mm) {
      // il radiatore va sopra
    } else if (dissi.mm <= kase.radiatore_altro_mm) {
      gpuMax = kase.gpu_max_radiatore_altro_mm;
    } else return false;
    return gpu === null || gpu.lunghezza_mm <= gpuMax;
  }

  function contorno(pezzi, cpu, ddr, gpu, r, f) {
    const piccolo = r.formato === "piccolo";
    const ho = new Set(r.ho_gia || []);
    const adatte = pezzi.scheda_madre.filter(x => x.socket === cpu.socket && x.ddr === ddr
      && (x.formato === "Mini ITX" || !piccolo));
    if (adatte.length === 0) return null;
    const vuoleMb = (f >= 2 || (f >= 1 && cpu.tdp > 65)) ? 2 : 1;
    let mb = primo(adatte, x => x.fascia >= vuoleMb);
    if (mb === null) {
      const alta = Math.max(...adatte.map(x => x.fascia));
      mb = primo(adatte, x => x.fascia === alta);
    }
    const minimoD = livelloDissipatore(cpu);
    const vuoleD = Math.max(minimoD, f >= 1 ? 2 : 1);
    const vuoleC = f === 0 ? 1 : 2;
    let dissi = null, kase = null;
    for (const [livD, clC] of [[vuoleD, vuoleC], [vuoleD, 1], [minimoD, vuoleC], [minimoD, 1]]) {
      let migliore = null;
      for (const d of pezzi.dissipatore) {
        if (d.livello < livD) continue;
        if (ho.has("case")) {
          if (migliore === null || d.prezzo < migliore[0]) migliore = [d.prezzo, d, null];
          continue;
        }
        for (const c of pezzi.case) {
          if (c.classe < clC || !staNelCase(c, d, gpu, mb, piccolo)) continue;
          if (migliore === null || d.prezzo + c.prezzo < migliore[0]) migliore = [d.prezzo + c.prezzo, d, c];
          break;
        }
      }
      if (migliore !== null) {
        dissi = migliore[1];
        kase = migliore[2];
        break;
      }
    }
    if (dissi === null) return null;
    let psu = null;
    if (!ho.has("alimentatore")) {
      const tipo = piccolo ? "SFX" : "ATX";
      const minimo = wattMinimi(cpu, gpu);
      const vuoleE = f >= 1 ? 2 : 0;
      psu = primo(pezzi.alimentatore, x => x.tipo === tipo && x.watt >= minimo && efficienza(x) >= vuoleE);
      if (psu === null) psu = primo(pezzi.alimentatore, x => x.tipo === tipo && x.watt >= minimo);
      if (psu === null) return null;
    }
    return [mb, dissi, kase, psu];
  }

  // Chiama fai(scelte, costo, phi) per ogni build compatibile nel budget, nello stesso ordine di Python.
  function candidati(pezzi, r, fai) {
    const ho = new Set(r.ho_gia || []);
    const budget = r.budget;
    const f = fascia(r);
    const kGpu = GPU_PER_RISOLUZIONE[r.uso] !== undefined ? GPU_PER_RISOLUZIONE[r.uso] : regole.GPU_ALTRI_USI;
    const gpus = variantiGpu(pezzi, r.gpu_marca);
    let dischi;
    if (ho.has("disco")) dischi = [null];
    else dischi = SSD_GB.map(g => primo(pezzi.disco, x => x.gb === g)).filter(d => d);
    const memo = new Map();
    for (const cpu of pezzi.cpu) {
      if (r.cpu_marca !== "qualsiasi" && cpu.marca !== r.cpu_marca) continue;
      for (const ddr of DDR_DA_SOCKET[cpu.socket]) {
        for (const gpu of (cpu.grafica > 0 ? [null] : []).concat(gpus)) {
          const k = cpu.socket + "|" + cpu.tdp + "|" + wattProcessore(cpu) + "|" + ddr + "|" + (gpu ? gpu.id : "-");
          if (!memo.has(k)) memo.set(k, contorno(pezzi, cpu, ddr, gpu, r, f));
          const c = memo.get(k);
          if (c === null) continue;
          const [mb, dissi, kase, psu] = c;
          const gGioco = gpu ? gpu.gioco : cpu.grafica;
          const fps = 1.0 / (1.0 / (gGioco * kGpu) + 1.0 / (cpu.gioco * regole.FPS_PROCESSORE));
          for (const gb of RAM_GB[ddr]) {
            const ram = primo(pezzi.ram, x => x.ddr === ddr && x.gb === gb);
            if (ram === null) continue;
            const base = cpu.prezzo + mb.prezzo + ram.prezzo + dissi.prezzo
              + (kase ? kase.prezzo : 0) + (psu ? psu.prezzo : 0) + (gpu ? gpu.prezzo : 0);
            for (const ssd of dischi) {
              const costo = base + (ssd ? ssd.prezzo : 0);
              if (costo > budget) continue;
              const phi = [
                Math.log(gGioco),
                (gpu ? gpu.gb : 0) / 16,
                (gpu ? gpu.banda : 0) / 1000,
                Math.log(cpu.gioco),
                Math.log(cpu.multi),
                Math.log(gb),
                Math.log(ssd ? ssd.gb : 1000),
                costo / budget,
                ddr === 5 ? 1.0 : 0.0,
                RECENTI.includes(cpu.socket) ? 1.0 : 0.0,
                gpu ? 0.0 : 1.0,
                Math.log(fps),
              ];
              fai({ cpu, scheda_madre: mb, ram, scheda_video: gpu, disco: ssd, alimentatore: psu, case: kase, dissipatore: dissi }, costo, phi);
            }
          }
        }
      }
    }
  }

  function qualita(cat, x) {
    if (cat === "alimentatore") return efficienza(x) * 10000 + x.watt;
    if (cat === "dissipatore") return x.livello;
    if (cat === "case") return x.classe;
    return x.fascia;
  }

  function vaBene(cat, x, s, r) {
    const piccolo = r.formato === "piccolo";
    if (cat === "alimentatore") return x.tipo === (piccolo ? "SFX" : "ATX") && x.watt >= wattMinimi(s.cpu, s.scheda_video);
    if (cat === "dissipatore") return s.case === null || staNelCase(s.case, x, s.scheda_video, s.scheda_madre, piccolo);
    if (cat === "case") return staNelCase(x, s.dissipatore, s.scheda_video, s.scheda_madre, piccolo);
    const mb = s.scheda_madre;
    if (x.socket !== mb.socket || x.ddr !== mb.ddr || (piccolo && x.formato !== "Mini ITX")) return false;
    return s.case === null || staNelCase(s.case, s.dissipatore, s.scheda_video, x, piccolo);
  }

  // Con quello che avanza, alza il contorno di un gradino alla volta (come riempi in motore.py).
  function riempi(pezzi, r, scelte, costo) {
    const s = Object.assign({}, scelte);
    let cambiato = true;
    while (cambiato) {
      cambiato = false;
      for (const cat of ["alimentatore", "dissipatore", "case", "scheda_madre"]) {
        const ora = s[cat];
        if (ora === null) continue;
        const resto = r.budget - costo;
        const q = qualita(cat, ora);
        for (const x of pezzi[cat]) {
          if (x.prezzo - ora.prezzo > resto) break;
          if (qualita(cat, x) > q && vaBene(cat, x, s, r)) {
            costo += x.prezzo - ora.prezzo;
            s[cat] = x;
            cambiato = true;
            break;
          }
        }
      }
    }
    return [s, costo];
  }

  function punteggio(w, phi) {
    let s = 0.0;
    for (let i = 0; i < phi.length; i++) s += w[i] * phi[i];
    return s;
  }

  // La build col punteggio più alto (a pari punteggio, entro 1e-9, vince la prima), col contorno alzato
  // da riempi. null se niente entra nel budget.
  function migliore(pezzi, r, w) {
    let best = null;
    candidati(pezzi, r, (scelte, costo, phi) => {
      const s = punteggio(w, phi);
      if (best === null || s > best.punteggio + 1e-9) best = { punteggio: s, scelte, costo, phi };
    });
    if (best === null) return null;
    const [scelte, costo] = riempi(pezzi, r, best.scelte, best.costo);
    return { punteggio: best.punteggio, scelte, costo, phi: best.phi, costoCuore: best.costo };
  }

  return { USI, regole, fascia, wattProcessore, livelloDissipatore, wattMinimi, staNelCase, candidati, migliore, punteggio };
})();
