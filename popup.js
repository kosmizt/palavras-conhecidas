const aviso = document.getElementById("aviso");
const seletor = document.getElementById("idioma");
const seletorModo = document.getElementById("modo");
const blocoIdioma = document.getElementById("bloco-idioma");
const botaoLimpar = document.getElementById("limpar");
let dados = { ativo: "geral", modo: "geral", idiomas: { geral: {} }, textos: {} };

function completar(d) {
  d.modo = d.modo || "geral";
  d.textos = d.textos || {};
  d.idiomas = d.idiomas || { geral: {} };
  d.ativo = d.ativo || "geral";
  return d;
}

function salvar(depois) {
  chrome.storage.local.set({ dados: dados }, depois);
}

function desenharSeletor() {
  seletor.innerHTML = "";
  for (const nome of Object.keys(dados.idiomas)) {
    const op = document.createElement("option");
    op.value = nome;
    op.textContent = nome + " (" + Object.keys(dados.idiomas[nome]).length + ")";
    if (nome === dados.ativo) op.selected = true;
    seletor.appendChild(op);
  }
  seletorModo.value = dados.modo;
  blocoIdioma.hidden = dados.modo === "texto";
  botaoLimpar.hidden = dados.modo === "geral";
}

chrome.storage.local.get(["dados", "conhecidas"], (r) => {
  if (r.dados) {
    dados = completar(r.dados);
  } else if (r.conhecidas) {
    const antiga = Array.isArray(r.conhecidas)
      ? Object.fromEntries(r.conhecidas.map((p) => [p, ""]))
      : r.conhecidas;
    dados = completar({ ativo: "geral", idiomas: { geral: antiga } });
  }
  desenharSeletor();
});

document.getElementById("leitor").addEventListener("click", () => {
  chrome.tabs.create({ url: chrome.runtime.getURL("leitor.html") });
});

seletorModo.addEventListener("change", () => {
  dados.modo = seletorModo.value;
  salvar(() => {
    desenharSeletor();
    aviso.textContent = { geral: "Modo: geral.", texto: "Modo: só este texto.", soma: "Modo: este texto + geral." }[dados.modo];
  });
});

seletor.addEventListener("change", () => {
  dados.ativo = seletor.value;
  salvar(() => { aviso.textContent = "Idioma: " + dados.ativo; });
});

document.getElementById("novo").addEventListener("click", () => {
  const nome = (prompt("Nome do idioma (ex.: russo):") || "").trim().toLowerCase();
  if (!nome) return;
  if (!(nome in dados.idiomas)) dados.idiomas[nome] = {};
  dados.ativo = nome;
  salvar(desenharSeletor);
});

// zera a lista da pagina que esta aberta na aba atual
botaoLimpar.addEventListener("click", () => {
  chrome.tabs.query({ active: true, currentWindow: true }, (abas) => {
    const url = new URL(abas[0].url);
    if (url.protocol.endsWith("extension:")) {
      aviso.textContent = "No leitor, use o botão Zerar do próprio leitor.";
      return;
    }
    const chave = url.origin + url.pathname + url.search;
    delete dados.textos[chave];
    salvar(() => { aviso.textContent = "Lista deste texto zerada."; });
  });
});

document.getElementById("exportar").addEventListener("click", () => {
  const texto = JSON.stringify(dados, null, 2);
  const blob = new Blob([texto], { type: "application/json" });
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = "palavras-conhecidas.json";
  link.click();
  aviso.textContent = "Arquivo exportado.";
});

document.getElementById("importar").addEventListener("click", () => {
  document.getElementById("arquivo").click();
});

document.getElementById("arquivo").addEventListener("change", (e) => {
  const arquivo = e.target.files[0];
  if (!arquivo) return;
  const leitor = new FileReader();
  leitor.onload = () => {
    try {
      const novo = JSON.parse(leitor.result);
      // aceita o formato novo (com idiomas) e o antigo (lista unica)
      const idiomas = novo.idiomas ? novo.idiomas : { geral: novo };
      for (const nome of Object.keys(idiomas)) {
        dados.idiomas[nome] = Object.assign(dados.idiomas[nome] || {}, idiomas[nome]);
      }
      if (novo.textos) {
        for (const k of Object.keys(novo.textos)) {
          dados.textos[k] = Object.assign(dados.textos[k] || {}, novo.textos[k]);
        }
      }
      salvar(() => {
        desenharSeletor();
        aviso.textContent = "Importado.";
      });
    } catch (erro) {
      aviso.textContent = "Arquivo inválido.";
    }
  };
  leitor.readAsText(arquivo);
});
