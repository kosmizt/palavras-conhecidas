// O leitor reaproveita o conteudo.js (marcar, notas, modos) e o estilo.css.
// Cada texto aberto ganha uma chave propria em window.chaveDoLeitor.
pdfjsLib.GlobalWorkerOptions.workerSrc = "pdf.worker.min.js";

const statusEl = document.getElementById("status");
const destino = document.getElementById("texto");
const entradaArquivo = document.getElementById("arquivo");
const painelColar = document.getElementById("colar");
const areaColar = document.getElementById("areaColar");
const seletorModoLeitor = document.getElementById("modo");

function resumo(s) {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0;
  return (h >>> 0).toString(36);
}

function mostrarTexto(chave, paginas) {
  window.chaveDoLeitor = chave;
  destino.innerHTML = "";
  paginas.forEach((txt, i) => {
    if (paginas.length > 1) {
      const titulo = document.createElement("div");
      titulo.className = "pagina-titulo sem-marca";
      titulo.textContent = "página " + (i + 1);
      destino.appendChild(titulo);
    }
    const bloco = document.createElement("div");
    bloco.className = "bloco";
    bloco.textContent = txt;
    destino.appendChild(bloco);
  });
  marcarTudo();
  window.scrollTo(0, 0);
}

// junta os pedacos de texto de uma pagina do PDF em linhas e paragrafos
function montarTexto(itens) {
  let texto = "";
  let ultimoY = null;
  for (const it of itens) {
    if (!("str" in it)) continue;
    const y = it.transform ? it.transform[5] : null;
    const altura = it.height || 10;
    if (ultimoY !== null && y !== null && texto && Math.abs(ultimoY - y) > altura * 2.2) {
      texto = texto.replace(/[ \n]+$/, "") + "\n\n";
    }
    texto += it.str;
    if (it.hasEOL) texto += "\n";
    if (y !== null && it.str.trim() !== "") ultimoY = y;
  }
  // junta palavras hifenizadas no fim da linha
  return texto.replace(/(\p{L})-\n(\p{Ll})/gu, "$1$2").trim();
}

async function lerPdf(bytes, chave, nome) {
  statusEl.textContent = "Abrindo...";
  const pdf = await pdfjsLib.getDocument({ data: bytes, isEvalSupported: false }).promise;
  const paginas = [];
  for (let n = 1; n <= pdf.numPages; n++) {
    statusEl.textContent = "Lendo página " + n + " de " + pdf.numPages + "...";
    const pagina = await pdf.getPage(n);
    const conteudo = await pagina.getTextContent();
    paginas.push(montarTexto(conteudo.items));
  }
  if (paginas.every((p) => p === "")) {
    statusEl.textContent = "Este PDF não tem texto selecionável (parece digitalizado). Seria preciso OCR.";
    return;
  }
  mostrarTexto(chave, paginas);
  statusEl.textContent = nome + " (" + pdf.numPages + (pdf.numPages === 1 ? " página)" : " páginas)");
}

document.getElementById("abrir").addEventListener("click", () => entradaArquivo.click());

entradaArquivo.addEventListener("change", async () => {
  const f = entradaArquivo.files[0];
  if (!f) return;
  const chave = "leitor:" + f.name + ":" + f.size;
  try {
    if (/\.pdf$/i.test(f.name) || f.type === "application/pdf") {
      await lerPdf(new Uint8Array(await f.arrayBuffer()), chave, f.name);
    } else {
      mostrarTexto(chave, [await f.text()]);
      statusEl.textContent = f.name;
    }
  } catch (erro) {
    statusEl.textContent = "Não é possível abrir: " + erro.message;
  }
  entradaArquivo.value = "";
});

document.getElementById("endereco").addEventListener("click", async () => {
  const url = (prompt("Endereço do PDF:") || "").trim();
  if (!url) return;
  statusEl.textContent = "Baixando...";
  try {
    const resposta = await fetch(url);
    if (!resposta.ok) throw new Error("erro " + resposta.status);
    const bytes = new Uint8Array(await resposta.arrayBuffer());
    await lerPdf(bytes, "leitor:" + url, url.split("/").pop() || url);
  } catch (erro) {
    statusEl.textContent = "Não é possível abrir: " + erro.message;
  }
});

document.getElementById("colarBtn").addEventListener("click", () => {
  painelColar.style.display = painelColar.style.display === "block" ? "none" : "block";
  areaColar.focus();
});

document.getElementById("mostrarColado").addEventListener("click", () => {
  const t = areaColar.value;
  if (!t.trim()) return;
  mostrarTexto("leitor:colado:" + resumo(t), [t]);
  statusEl.textContent = "Texto colado";
  painelColar.style.display = "none";
});

// modo (geral, so este texto, soma) tambem pode ser trocado aqui
seletorModoLeitor.addEventListener("change", () => {
  dados.modo = seletorModoLeitor.value;
  salvar();
  marcarTudo();
});

chrome.storage.local.get("dados", (r) => {
  if (r.dados && r.dados.modo) seletorModoLeitor.value = r.dados.modo;
});

chrome.storage.onChanged.addListener((mudancas) => {
  if (mudancas.dados && mudancas.dados.newValue) {
    seletorModoLeitor.value = mudancas.dados.newValue.modo || "geral";
  }
});

document.getElementById("zerar").addEventListener("click", () => {
  if (!window.chaveDoLeitor) return;
  delete dados.textos[window.chaveDoLeitor];
  salvar();
  marcarTudo();
  statusEl.textContent = "Lista deste texto zerada.";
});
