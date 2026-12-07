// dados: modo ("geral", "texto" ou "soma"), idioma ativo,
// listas por idioma e listas por texto (uma para cada endereco de pagina)
let dados = { ativo: "geral", modo: "geral", idiomas: { geral: {} }, textos: {} };

function chaveTexto() {
  // o leitor define window.chaveDoLeitor para cada texto aberto
  if (window.chaveDoLeitor) return window.chaveDoLeitor;
  return location.origin + location.pathname + location.search;
}

function listaGeral() {
  if (!dados.idiomas[dados.ativo]) dados.idiomas[dados.ativo] = {};
  return dados.idiomas[dados.ativo];
}

function listaTexto() {
  const k = chaveTexto();
  if (!dados.textos[k]) dados.textos[k] = {};
  return dados.textos[k];
}

// lista escolhida pelo atalho: "geral" (idioma ativo) ou "texto" (este texto)
function listaDe(qual) {
  return qual === "geral" ? listaGeral() : listaTexto();
}

// listas que aparecem marcadas na pagina, conforme o modo
function listasVisiveis() {
  if (dados.modo === "geral") return { geral: listaGeral(), texto: {} };
  if (dados.modo === "texto") return { geral: {}, texto: listaTexto() };
  return { geral: listaGeral(), texto: listaTexto() };
}

function normalizar(p) {
  return p.toLowerCase().replace(/^[^\p{L}]+|[^\p{L}]+$/gu, "");
}

function limparMarcas() {
  // some com a dica se ela estava aberta (a palavra sob o mouse vai ser refeita)
  if (dica) {
    dica.remove();
    dica = null;
  }
  document.querySelectorAll("span.palavra-conhecida").forEach((s) => {
    s.replaceWith(document.createTextNode(s.textContent));
  });
  document.body.normalize();
}

function marcarTudo() {
  limparMarcas();
  const { geral, texto } = listasVisiveis();
  const total = Object.keys(geral).length + Object.keys(texto).length;
  if (total === 0) return;
  const andador = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT, {
    acceptNode(n) {
      const pai = n.parentElement;
      if (!pai || ["SCRIPT", "STYLE", "TEXTAREA", "INPUT"].includes(pai.tagName)) {
        return NodeFilter.FILTER_REJECT;
      }
      if (pai.closest("#caixa-nota, #dica-nota, .sem-marca")) return NodeFilter.FILTER_REJECT;
      return NodeFilter.FILTER_ACCEPT;
    },
  });
  const nos = [];
  while (andador.nextNode()) nos.push(andador.currentNode);
  for (const no of nos) {
    const partes = no.textContent.split(/(\p{L}+)/gu);
    const achou = partes.some((p) => {
      const c = normalizar(p);
      return c in geral || c in texto;
    });
    if (!achou) continue;
    const frag = document.createDocumentFragment();
    for (const p of partes) {
      const chave = normalizar(p);
      const nogeral = chave in geral;
      const notexto = chave in texto;
      if (nogeral || notexto) {
        const s = document.createElement("span");
        s.className = "palavra-conhecida";
        // geral: azul | so este texto: rosa
        // soma: o que vem da lista geral fica lilas, o que e so do texto fica rosa
        if (dados.modo === "geral") s.classList.add("cor-geral");
        else if (dados.modo === "texto") s.classList.add("cor-texto");
        else if (notexto && !nogeral) s.classList.add("cor-texto");
        s.dataset.palavra = chave;
        s.textContent = p;
        frag.appendChild(s);
      } else {
        frag.appendChild(document.createTextNode(p));
      }
    }
    no.replaceWith(frag);
  }
}

function salvar() {
  chrome.storage.local.set({ dados: dados });
}

function completar(d) {
  d.modo = d.modo || "geral";
  d.textos = d.textos || {};
  d.idiomas = d.idiomas || { geral: {} };
  d.ativo = d.ativo || "geral";
  return d;
}

// carrega e migra formatos antigos
chrome.storage.local.get(["dados", "conhecidas"], (r) => {
  if (r.dados) {
    dados = completar(r.dados);
  } else if (r.conhecidas) {
    const antiga = Array.isArray(r.conhecidas)
      ? Object.fromEntries(r.conhecidas.map((p) => [p, ""]))
      : r.conhecidas;
    dados = completar({ ativo: "geral", idiomas: { geral: antiga } });
    salvar();
  }
  marcarTudo();
});

// atualiza a pagina quando a janelinha troca de modo, de idioma ou importa
chrome.storage.onChanged.addListener((mudancas) => {
  if (mudancas.dados) {
    dados = completar(mudancas.dados.newValue);
    marcarTudo();
  }
});

// ---- nota de uma palavra: a do texto tem prioridade sobre a geral ----
function notaDe(palavra) {
  const { geral, texto } = listasVisiveis();
  return texto[palavra] || geral[palavra] || "";
}

// ---- dica ao passar o mouse ----
let dica = null;

document.addEventListener("mouseover", (e) => {
  const alvo = e.target.closest && e.target.closest("span.palavra-conhecida");
  if (!alvo) return;
  const nota = notaDe(alvo.dataset.palavra);
  if (!nota) return;
  dica = document.createElement("div");
  dica.id = "dica-nota";
  dica.textContent = nota;
  document.body.appendChild(dica);
  const r = alvo.getBoundingClientRect();
  dica.style.left = r.left + window.scrollX + "px";
  dica.style.top = r.bottom + window.scrollY + 4 + "px";
});

document.addEventListener("mouseout", (e) => {
  if (e.target.closest && e.target.closest("span.palavra-conhecida") && dica) {
    dica.remove();
    dica = null;
  }
});

// ---- caixinha para escrever a nota (de uma ou de varias palavras) ----
function abrirCaixa(palavras, x, y, qual) {
  const antiga = document.getElementById("caixa-nota");
  if (antiga) antiga.remove();
  const alvo = listaDe(qual);
  const caixa = document.createElement("div");
  caixa.id = "caixa-nota";
  caixa.style.left = x + "px";
  caixa.style.top = y + "px";
  const titulo = document.createElement("div");
  const origem = qual === "geral" ? dados.ativo : "este texto";
  titulo.textContent =
    (palavras.length === 1 ? palavras[0] : palavras.length + " palavras") + " (" + origem + ")";
  titulo.style.fontWeight = "bold";
  const campo = document.createElement("textarea");
  // se todas tem a mesma nota, mostra ela; senao, comeca vazio
  const notas = new Set(palavras.map((p) => alvo[p] || ""));
  campo.value = notas.size === 1 ? [...notas][0] : "";
  const botao = document.createElement("button");
  botao.textContent = "Salvar";
  botao.addEventListener("click", () => {
    for (const p of palavras) {
      // varias palavras + nota vazia: nao apaga as notas que ja existem
      if (palavras.length > 1 && campo.value === "" && p in alvo) continue;
      alvo[p] = campo.value;
    }
    salvar();
    marcarTudo();
    caixa.remove();
  });
  caixa.append(titulo, campo, botao);
  document.body.appendChild(caixa);
  campo.focus();
}

// Alt+1 / Alt+2: marcar / nota na lista GERAL (idioma ativo)
// Alt+K / Alt+N: marcar / nota na lista DESTE TEXTO
// Alt+Shift+1 / Alt+Shift+K: REMOVE da lista geral / deste texto todas as palavras
// do trecho selecionado, estejam todas marcadas ou nao
// Usa e.code (a tecla fisica) e ignora Ctrl, porque no teclado ABNT2 o AltGr
// conta como Ctrl+Alt e escreve caracteres como ¹ e ².
const ATALHOS = {
  Digit1: { qual: "geral", acao: "marcar" },
  Digit2: { qual: "geral", acao: "nota" },
  KeyK: { qual: "texto", acao: "marcar" },
  KeyN: { qual: "texto", acao: "nota" },
};

// palavras unicas de um trecho selecionado
function palavrasDaSelecao(texto) {
  const lista = (texto.match(/\p{L}+/gu) || []).map(normalizar).filter(Boolean);
  return [...new Set(lista)];
}

document.addEventListener("keydown", (e) => {
  if (!e.altKey || e.ctrlKey || e.metaKey) return;
  let atalho = ATALHOS[e.code];
  if (!atalho) return;
  if (e.shiftKey) {
    // com Shift, so Digit1 e KeyK valem, e viram "remover"
    if (e.code !== "Digit1" && e.code !== "KeyK") return;
    atalho = { qual: atalho.qual, acao: "remover" };
  }
  const selecao = window.getSelection();
  const palavras = palavrasDaSelecao(selecao.toString());
  if (palavras.length === 0) return;
  e.preventDefault();
  if (palavras.length > 100 && !confirm("Isto afeta " + palavras.length + " palavras. Continuar?")) return;

  const alvo = listaDe(atalho.qual);
  if (atalho.acao === "remover") {
    for (const p of palavras) delete alvo[p];
    salvar();
    marcarTudo();
  } else if (atalho.acao === "marcar") {
    // todas ja marcadas: desmarca todas; senao, adiciona as que faltam
    if (palavras.every((p) => p in alvo)) {
      for (const p of palavras) delete alvo[p];
    } else {
      for (const p of palavras) if (!(p in alvo)) alvo[p] = "";
    }
    salvar();
    marcarTudo();
  } else {
    const r = selecao.getRangeAt(0).getBoundingClientRect();
    for (const p of palavras) if (!(p in alvo)) alvo[p] = "";
    abrirCaixa(palavras, r.left + window.scrollX, r.bottom + window.scrollY + 6, atalho.qual);
  }
});
