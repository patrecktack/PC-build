// La pagina: legge il modulo, chiede la build al motore coi pesi dell'IA e coi pezzi del negozio scelto, la mostra.
// I prezzi dei pezzi sono in centesimi (interi): il budget si moltiplica per 100 prima di darlo al motore.
"use strict";

(() => {
  const N = window.NEGOZI;
  const M = window.MODELLO;
  const $ = s => document.querySelector(s);
  const $$ = s => [...document.querySelectorAll(s)];

  const NOMI_USO = {
    gioco_1080: "Giochi a 1080p", gioco_1440: "Giochi a 1440p", gioco_4k: "Giochi in 4K",
    streaming: "Giochi e streaming", ufficio: "Ufficio e studio", foto_video: "Foto e video",
    rendering: "Rendering 3D", ia_locale: "IA in locale",
  };
  const NOMI_CAT = {
    cpu: "Processore", scheda_madre: "Scheda madre", ram: "RAM", scheda_video: "Scheda video",
    disco: "Disco", alimentatore: "Alimentatore", case: "Case", dissipatore: "Dissipatore",
  };
  const NOMI_CARATT = ["Scheda video nei giochi", "Memoria della scheda video", "Banda della scheda video",
    "Processore nei giochi", "Processore su più core", "RAM", "Disco", "Budget usato", "RAM DDR5",
    "Piattaforma recente", "Grafica integrata", "Giochi: processore e scheda in equilibrio"];
  const NOMI_LIVELLO = { 1: "fino a 120 W", 2: "fino a 200 W", 3: "oltre 200 W" };
  const LARGO = window.matchMedia("(min-width: 980px)");

  // I soldi: centesimi -> testo. Franchi alla svizzera (CHF 1’234.50, CHF 286.–), euro all'italiana (1.234,50 €).
  function soldi(cent, moneta) {
    const intero = cent % 100 === 0;
    // useGrouping "always": anche 7’000 e 1.500 col separatore (di norma it-CH e it-IT lo mettono da 10’000).
    const opz = { minimumFractionDigits: intero ? 0 : 2, maximumFractionDigits: 2, useGrouping: "always" };
    if (moneta === "CHF") return "CHF " + (cent / 100).toLocaleString("it-CH", opz) + (intero ? ".–" : "");
    return (cent / 100).toLocaleString("it-IT", opz) + " €";
  }
  const dataLunga = d => new Date(d + "T12:00:00").toLocaleDateString("it-IT", { day: "numeric", month: "long", year: "numeric" });
  const dataCorta = d => new Date(d + "T12:00:00").toLocaleDateString("it-IT", { day: "numeric", month: "numeric" });
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

  function leggi(chiave) { try { return window.localStorage.getItem(chiave); } catch (e) { return null; } }
  function scrivi(chiave, v) { try { window.localStorage.setItem(chiave, v); } catch (e) { /* niente */ } }

  $("#n-esempi").textContent = M.misura.tutti.build;

  // Il negozio: si ricorda la scelta (solo in questo browser).
  const ricordato = leggi("buildpc.negozio");
  if (ricordato && N[ricordato]) $(`input[name=negozio][value=${ricordato}]`).checked = true;
  const chiaveNegozio = () => document.querySelector("input[name=negozio]:checked").value;

  function mostraNegozio() {
    const neg = N[chiaveNegozio()].negozio;
    const chf = neg.moneta === "CHF";
    $("#moneta-prima").textContent = chf ? "CHF" : "";
    $("#moneta-dopo").textContent = chf ? "" : "€";
    $("#scala-min").textContent = soldi(60000, neg.moneta);
    $("#scala-max").textContent = soldi(700000, neg.moneta);
    const c = neg.conta;
    let t;
    if (c.veri === 0) {
      t = `<strong>Prezzi stimati</strong> per ${esc(neg.nome)}, in ${chf ? "franchi" : "euro"}: i prezzi del negozio non ci sono ancora. Controlla sempre il prezzo nel negozio.`;
    } else {
      t = `<strong>Prezzi di ${esc(neg.nome)}</strong> in ${chf ? "franchi" : "euro"}, visti con la ricerca sul web il ${dataLunga(neg.data_prezzi)}: possono essere cambiati, controllali nel negozio prima di comprare.` +
        (c.non_disponibili ? ` Abbiamo tolto i ${c.non_disponibili} pezzi che la ricerca dava non disponibili. Il prezzo e la disponibilità di oggi li vedi col pulsante «Vedi su ${esc(neg.nome)}» di ogni pezzo.` : "") +
        (c.stimati ? ` ${c.stimati} pezzi su ${c.veri + c.stimati} hanno ancora un prezzo stimato, segnato «stimato».` : "");
    }
    $("#nota-prezzi").innerHTML = t;
  }
  $$("input[name=negozio]").forEach(i => i.addEventListener("change", () => {
    scrivi("buildpc.negozio", chiaveNegozio());
    mostraNegozio();
    if (ultima) calcola(false);
  }));
  mostraNegozio();

  // Budget: cursore e numero vanno insieme.
  const cursore = $("#budget-cursore"), numero = $("#budget");
  cursore.addEventListener("input", () => { numero.value = cursore.value; });
  numero.addEventListener("input", () => { cursore.value = Math.min(Math.max(+numero.value || 0, 600), 7000); });

  // La risoluzione serve solo per i giochi.
  function mostraRisoluzione() {
    $("#campo-risoluzione").hidden = document.querySelector("input[name=uso]:checked").value !== "gioco";
  }
  $$("input[name=uso]").forEach(i => i.addEventListener("change", mostraRisoluzione));
  mostraRisoluzione();

  function leggiNote(testo, r) {
    const capito = [];
    const t = testo.toLowerCase();
    if (/piccol|mini|itx/.test(t) && r.formato !== "piccolo") { r.formato = "piccolo"; capito.push("lo vuoi piccolo (Mini ITX)"); }
    if (/ho gi[aà]|già ho|gia ho/.test(t)) {
      if (/\bcase\b/.test(t) && !r.ho_gia.includes("case")) { r.ho_gia.push("case"); capito.push("hai già il case"); }
      if (/alimentator/.test(t) && !r.ho_gia.includes("alimentatore")) { r.ho_gia.push("alimentatore"); capito.push("hai già l'alimentatore"); }
      if (/\b(disco|ssd)\b/.test(t) && !r.ho_gia.includes("disco")) { r.ho_gia.push("disco"); capito.push("hai già il disco"); }
    }
    return capito;
  }

  function leggiModulo() {
    const val = n => document.querySelector(`input[name=${n}]:checked`).value;
    let uso = val("uso");
    if (uso === "gioco") uso = "gioco_" + val("risoluzione");
    const r = {
      uso, budget: Math.round(+numero.value || 0) * 100, cpu_marca: val("cpu_marca"), gpu_marca: val("gpu_marca"),
      formato: val("formato"), ho_gia: $$("input[name=ho_gia]:checked").map(i => i.value),
      unita: 100,   // prezzi e budget in centesimi: le fasce del contorno si contano in franchi o euro
    };
    const capito = leggiNote($("#note").value, r);
    return { r, capito };
  }

  function dettaglio(cat, x) {
    switch (cat) {
      case "cpu": return `${x.core} core · socket ${x.socket} · ${x.tdp} W di base, circa ${Math.round(Motore.wattProcessore(x))} sotto carico` + (x.grafica ? " · grafica integrata" : "");
      case "scheda_madre": return `socket ${x.socket} · DDR${x.ddr} · ${x.formato}`;
      case "ram": return `${x.gb} GB (2 moduli) · DDR${x.ddr}` + (x.mhz ? `-${x.mhz}` : "");
      case "scheda_video": return `${x.gb} GB · ${x.banda} GB/s · ${x.consumo} W` + (x.lunghezza_mm ? ` · lunga ${x.lunghezza_mm} mm` : "");
      case "disco": return (x.gb >= 1000 ? x.gb / 1000 + " TB" : x.gb + " GB") + " · SSD M.2 NVMe";
      case "alimentatore": return `${x.watt} W · ${x.tipo}` + (x.efficienza ? ` · 80+ ${x.efficienza}` : "");
      case "case": return `${x.tipo} · scheda video fino a ${x.gpu_max_mm} mm · dissipatore fino a ${x.dissipatore_max_mm} mm`;
      case "dissipatore": return (x.tipo === "liquido" ? `a liquido, radiatore da ${x.mm} mm` : `ad aria, alto ${x.altezza_mm} mm`) +
        ` · per processori ${NOMI_LIVELLO[x.livello]}`;
    }
    return "";
  }

  function piuEconomica(pezzi, r) {
    let min = null;
    // unita 1e12: per il motore il budget vale 1, quindi fascia 0, il contorno più semplice
    Motore.candidati(pezzi, Object.assign({}, r, { budget: 1e12, unita: 1e12 }), (s, costo) => { if (min === null || costo < min) min = costo; });
    return min;
  }

  function rigaPezzo(cat, x, neg) {
    const s = soldi(x.prezzo, neg.moneta);
    const segno = x.stimato
      ? `<span class="segno stimato" title="Prezzo stimato da noi: il prezzo del negozio non c'è ancora">stimato</span>`
      : `<span class="segno visto" title="Prezzo visto con la ricerca sul web il ${dataLunga(x.visto)}: controllalo nel negozio">visto il ${dataCorta(x.visto)}</span>`;
    // «Vedi su»: la pagina del prodotto, con il prezzo e la disponibilità di oggi (Patrick, 05/12/2026 15:42:29);
    // «Cerca su»: per i pezzi che hanno solo il link di ricerca del negozio
    const cerca = x.stimato || /\/(search|s)\?/.test(x.link);
    const testoLink = (cerca ? "Cerca su " : "Vedi su ") + neg.nome;
    return `<li><span class="riga-cat"><span class="cat">${NOMI_CAT[cat]}</span>${segno}</span>` +
      `<span class="nome">${esc(x.nome)}</span><span class="prezzo">${s}</span>` +
      `<span class="dettaglio">${esc(dettaglio(cat, x))}</span>` +
      `<a class="link" href="${esc(x.link)}" target="_blank" rel="noopener noreferrer" title="Il prezzo e la disponibilità di oggi, nel negozio">${esc(testoLink)} ↗</a>` +
      (x.nome_catalogo ? `<span class="al-posto">Stesso tipo del modello del nostro catalogo: ${esc(x.nome_catalogo)}</span>` : "") +
      `</li>`;
  }

  function rigaVuota(cat, testo, neg) {
    return `<li><span class="riga-cat"><span class="cat">${NOMI_CAT[cat]}</span></span>` +
      `<span class="nome">${testo}</span><span class="prezzo">${soldi(0, neg.moneta)}</span></li>`;
  }

  function mostra(chiave, r, capito) {
    const out = $("#risultato");
    out.classList.add("pieno");
    const neg = N[chiave].negozio;
    const pezzi = N[chiave].pezzi;
    const m = neg.moneta;
    const w = M.pesi[r.uso];
    const b = Motore.migliore(pezzi, r, w);
    const notaNote = capito.length ? `<p class="capito">Dalle note ho capito: ${esc(capito.join("; "))}.</p>` : "";
    const sopra = `<p class="sopra">${esc(neg.nome)} · prezzi in ${m}</p>`;
    if (b === null) {
      const min = piuEconomica(pezzi, r);
      out.innerHTML = `<div class="ris-testa"><div>${sopra}<h2>Non entra nel budget</h2></div></div>${notaNote}` +
        `<p>Con ${soldi(r.budget, m)} non c'è una build con queste scelte.` +
        (min && min > r.budget ? ` La più economica costa <strong>${soldi(min, m)}</strong>.`
          : min ? " Prova un budget un po' più alto: sopra certe cifre il motore vuole anche un contorno migliore."
          : " Prova a cambiare le marche o la grandezza.") + `</p>`;
      return;
    }
    const s = b.scelte;
    const ordine = ["cpu", "scheda_video", "scheda_madre", "ram", "disco", "alimentatore", "case", "dissipatore"];
    let righe = "";
    for (const cat of ordine) {
      const x = s[cat];
      if (x === null && cat === "scheda_video") righe += rigaVuota(cat, "Nessuna: basta la grafica del processore", neg);
      else if (x === null) righe += rigaVuota(cat, "Già tuo", neg);
      else righe += rigaPezzo(cat, x, neg);
    }

    const wCpu = Math.round(Motore.wattProcessore(s.cpu));
    const consumo = wCpu + (s.scheda_video ? s.scheda_video.consumo : 0) + Motore.regole.ALTRO_W;
    const controlli = [
      `Processore e scheda madre: stesso socket (${s.cpu.socket}).`,
      `RAM DDR${s.ram.ddr}, come vuole la scheda madre.`,
    ];
    if (s.alimentatore) controlli.push(`Alimentatore da ${s.alimentatore.watt} W per circa ${consumo} W di consumo (margine ${Math.round((s.alimentatore.watt / consumo - 1) * 100)}%).`);
    const d = s.dissipatore, k = s.case, g = s.scheda_video;
    controlli.push(`Dissipatore ${d.tipo === "liquido" ? "a liquido" : "ad aria"} per processori ${NOMI_LIVELLO[d.livello]}: il processore sotto carico arriva a circa ${wCpu} W` +
      (wCpu > s.cpu.tdp + 5 ? ` (${s.cpu.tdp} W è il consumo di base).` : "."));
    if (k) {
      controlli.push(`Case ${k.tipo}: ci sta una scheda madre ${s.scheda_madre.formato}.`);
      let gpuMax = k.gpu_max_mm;
      if (d.tipo === "aria") controlli.push(`Dissipatore alto ${d.altezza_mm} mm: nel case ne entrano fino a ${k.dissipatore_max_mm} mm.`);
      else if (d.mm <= k.radiatore_sopra_mm) controlli.push(`Radiatore da ${d.mm} mm: va sopra (il case ne prende fino a ${k.radiatore_sopra_mm} mm).`);
      else {
        gpuMax = k.gpu_max_radiatore_altro_mm;
        controlli.push(`Radiatore da ${d.mm} mm: va davanti o di lato (il case ne prende fino a ${k.radiatore_altro_mm} mm).`);
      }
      if (g) controlli.push(`Scheda video lunga ${g.lunghezza_mm} mm: nel case ne entrano fino a ${gpuMax} mm` +
        (gpuMax !== k.gpu_max_mm ? " con il radiatore davanti." : "."));
    }
    controlli.push(`Totale nel budget: ${soldi(b.costo, m)} su ${soldi(r.budget, m)}.`);

    const avvisi = [];
    if (s.cpu.nota_bios) avvisi.push("BIOS: " + s.cpu.nota_bios + ".");
    if (!s.alimentatore) avvisi.push(`Il tuo alimentatore deve avere almeno ${Math.ceil(consumo * Motore.regole.MARGINE_ALIMENTATORE / 50) * 50} W.`);
    if (!s.case) avvisi.push(`Controlla che nel tuo case stiano una scheda madre ${s.scheda_madre.formato}` + (s.scheda_video && s.scheda_video.lunghezza_mm ? ` e una scheda video lunga ${s.scheda_video.lunghezza_mm} mm.` : "."));
    if (!s.disco) avvisi.push("Il disco non è nella build: serve il tuo.");
    if (g && g.lunghezza_stimata) avvisi.push(`La lunghezza della scheda video (${g.lunghezza_mm} mm) è quella del modello più lungo con lo stesso chip nel nostro catalogo: controllala sulla pagina del prodotto.`);
    const nStimati = ordine.filter(c => s[c] && s[c].stimato).length;
    if (nStimati) avvisi.push(`${nStimati === 1 ? "Un prezzo è stimato" : nStimati + " prezzi sono stimati"} da noi: il prezzo vero lo vedi nel negozio.`);
    if (nStimati < ordine.filter(c => s[c]).length) avvisi.push(`I prezzi «visti» vengono dalla ricerca sul web del ${dataLunga(neg.data_prezzi)}: possono essere cambiati.`);

    const coppie = w.map((v, i) => [NOMI_CARATT[i], v]).filter(c => c[1] > 0.01).sort((a, c) => c[1] - a[1]).slice(0, 6);
    const max = coppie.length ? coppie[0][1] : 1;
    const barre = coppie.map(([n, v]) => `<span>${n}</span><span class="barra" style="width:${Math.round(v / max * 100)}%"></span>`).join("");
    const quota = Math.min(100, Math.round(b.costo / r.budget * 100));
    const resto = r.budget - b.costo;
    // Se avanza più del 5% si dice perché (Patrick, 04/12 20:27:48: «una build decente che sfrutta tutti i soldi»).
    if (resto > r.budget * 0.05) {
      let perche = "Con i pezzi del nostro catalogo non c'è una build migliore che stia in questo budget.";
      if (r.formato === "piccolo" && k) perche += ` Il formato piccolo (${k.nome}) prende schede video fino a ${k.gpu_max_mm} mm e dissipatori fino a ${k.dissipatore_max_mm} mm: le schede più potenti non ci stanno.`;
      avvisi.unshift(`Avanzano ${soldi(resto, m)}, il ${100 - quota}% del budget. ${perche}`);
    }

    out.innerHTML =
      `<div class="ris-testa"><div>${sopra}<h2>${NOMI_USO[r.uso]}</h2></div></div>${notaNote}` +
      `<div class="totale"><span class="cifra">${soldi(b.costo, m)}</span><span class="resto">su ${soldi(r.budget, m)} · usato il ${quota}%` +
      (resto > 0 ? ` · avanzano ${soldi(resto, m)}` : "") + `</span></div>` +
      `<div class="uso-budget" role="img" aria-label="Usato il ${quota}% del budget"><span style="width:${quota}%"></span></div>` +
      `<ul class="pezzi">${righe}</ul>` +
      `<h3>Controlli fatti</h3><ul class="controlli">${controlli.map(c => `<li>${esc(c)}</li>`).join("")}</ul>` +
      `<h3>Da sapere</h3><ul class="avvisi">${avvisi.map(a => `<li>${esc(a)}</li>`).join("")}</ul>` +
      `<h3>Cosa conta di più per l'IA, per questo uso</h3><div class="barre">${barre}</div>`;
  }

  let ultima = false;
  function calcola(scorri) {
    const { r, capito } = leggiModulo();
    if (!(r.budget >= 30000)) { numero.focus(); return; }
    ultima = true;
    mostra(chiaveNegozio(), r, capito);
    if (scorri && !LARGO.matches) $("#risultato").scrollIntoView({ behavior: "smooth", block: "start" });
  }

  $("#modulo").addEventListener("submit", ev => { ev.preventDefault(); calcola(true); });
})();
