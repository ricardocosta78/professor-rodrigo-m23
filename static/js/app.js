/* ── STATE ── */
let voiceKey        = localStorage.getItem("voice") || "pt_masculino_duarte";
let autoVoice       = localStorage.getItem("auto_voice") !== "false";
let messages        = [];
let uploadedText    = "";
let uploadedName    = "";
let uploadedIsText  = false;
let isSending       = false;
let sessionHistory  = loadHistory();

const audio = document.getElementById("audioPlayer");

const GREETING_TEXT =
  "Olá! Sou o Professor Rodrigo. 🧮\n\n" +
  "Tenho 28 anos de experiência a ensinar Matemática e a preparar adultos para o exame ACFES da Universidade Aberta.\n\n" +
  "O exame dura 2 horas, vale 20 valores e NÃO permite calculadora. Com boa preparação é perfeitamente acessível.\n\n" +
  "Escolhe um tema ou aula rápida no painel esquerdo, ou escreve-me diretamente. 📐";

function loadHistory() {
  try {
    const parsed = JSON.parse(localStorage.getItem("acfes_mat_history") || "[]");
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

/* ── INIT ── */
document.addEventListener("DOMContentLoaded", () => {
  const voiceSelect = document.getElementById("voiceSelect");
  if (voiceSelect) {
    if ([...voiceSelect.options].some(o => o.value === voiceKey)) {
      voiceSelect.value = voiceKey;
    } else if (voiceSelect.options.length > 0) {
      voiceKey = voiceSelect.options[0].value;
    }
  }

  const autoToggle = document.getElementById("autoVoiceToggle");
  if (autoToggle) autoToggle.checked = autoVoice;
  updateInputHint();

  renderPrograma();
  renderProgresso();
  renderMessage("assistant", GREETING_TEXT);
});

/* ── SIDEBAR (MOBILE) ── */
function toggleSidebar() {
  document.getElementById("sidebar")?.classList.toggle("open");
  document.getElementById("sidebarBackdrop")?.classList.toggle("open");
}

function closeSidebar() {
  document.getElementById("sidebar")?.classList.remove("open");
  document.getElementById("sidebarBackdrop")?.classList.remove("open");
}

/* ── TABS ── */
function setTab(tab) {
  ["aula", "progresso", "programa"].forEach(t => {
    const pane = document.getElementById("tab" + cap(t));
    if (pane) pane.style.display = t === tab ? "flex" : "none";
  });
  document.querySelectorAll(".tab[data-tab]").forEach(btn => {
    btn.classList.toggle("active", btn.dataset.tab === tab);
  });
  if (tab === "progresso") renderProgresso();
}

function cap(s) {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

/* ── VOICE ── */
function saveVoice(key) {
  voiceKey = key;
  localStorage.setItem("voice", key);
}

function saveAutoVoice(enabled) {
  autoVoice = Boolean(enabled);
  localStorage.setItem("auto_voice", String(autoVoice));
  updateInputHint();
}

function updateInputHint() {
  const hint = document.getElementById("inputHint");
  if (!hint) return;
  hint.textContent = autoVoice
    ? "Ctrl+Enter para enviar · A voz lê automaticamente as respostas do professor"
    : "Ctrl+Enter para enviar · Leitura automática desativada (usa 🔊 Ouvir quando quiseres)";
}

function testVoice() {
  speakText("Olá, sou o Professor Rodrigo. Vamos estudar Matemática juntos, passo a passo.");
}

async function speakText(text, btnEl = null) {
  const originalLabel = btnEl ? btnEl.textContent : null;
  if (btnEl) {
    btnEl.disabled = true;
    btnEl.textContent = "⏳ A gerar…";
  }
  try {
    const res = await fetch("/api/tts", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text, voice: voiceKey }),
    });
    const data = await res.json();
    if (!res.ok || !data.audio_url) {
      throw new Error(data.error || "Erro ao gerar áudio");
    }
    playAudio(data.audio_url);
    return data.audio_url;
  } catch (e) {
    console.error("TTS error:", e);
    return null;
  } finally {
    if (btnEl) {
      btnEl.disabled = false;
      btnEl.textContent = originalLabel;
    }
  }
}

function playAudio(url, onErrorFallback = null) {
  stopAudio();
  audio.src = url + "?t=" + Date.now();
  audio.onended = () => setSpeaking(false);
  audio.onerror = () => {
    setSpeaking(false);
    if (typeof onErrorFallback === "function") onErrorFallback();
  };
  setSpeaking(true);
  audio.play().catch(() => setSpeaking(false));
}

function stopAudio() {
  audio.pause();
  audio.currentTime = 0;
  setSpeaking(false);
}

function setSpeaking(on) {
  document.getElementById("profAvatar")?.classList.toggle("speaking", on);
  document.getElementById("speakingDot")?.classList.toggle("active", on);
}

/* ── CONVERSATION RESET ── */
function resetConversation() {
  if (isSending) return;
  if (messages.length > 0 && !confirm("Limpar a conversa atual e começar uma nova aula?")) {
    return;
  }
  stopAudio();
  clearUpload();
  messages = [];
  const container = document.getElementById("messages");
  if (container) container.innerHTML = "";
  renderMessage("assistant", GREETING_TEXT);
  setTab("aula");
  closeSidebar();
}

/* ── MESSAGES (RENDERING SEPARADO DO HISTÓRICO DA API) ── */
function renderMessage(role, content, options = {}) {
  const { audioUrl = null, isSystemNotice = false } = options;

  const wrap = document.createElement("div");
  wrap.className = "msg-wrap" + (role === "user" ? " user" : "");

  const av = document.createElement("div");
  av.className = "msg-avatar " + (role === "user" ? "user-av" : "prof-mat");
  av.textContent = role === "user" ? "🧑‍🎓" : "🧮";

  const bubble = document.createElement("div");
  bubble.className = "msg-bubble " + (role === "user" ? "user-msg" : "prof");

  if (role === "assistant") {
    const label = document.createElement("div");
    label.className = "msg-label mat";
    label.textContent = "PROF. RODRIGO";
    bubble.appendChild(label);
  }

  const txt = document.createElement("div");
  txt.className = "msg-text";
  txt.innerHTML = formatMessage(content);
  bubble.appendChild(txt);

  if (role === "assistant" && !isSystemNotice) {
    const actions = document.createElement("div");
    actions.className = "msg-actions";

    let cachedAudioUrl = audioUrl;
    let cachedVoice = audioUrl ? voiceKey : null;

    const btnOuvir = document.createElement("button");
    btnOuvir.type = "button";
    btnOuvir.className = "msg-btn btn-ouvir";
    btnOuvir.textContent = "🔊 Ouvir";
    btnOuvir.onclick = async () => {
      if (cachedAudioUrl && cachedVoice === voiceKey) {
        playAudio(cachedAudioUrl, async () => {
          // Se o MP3 tiver expirado no servidor, regenera uma vez
          cachedAudioUrl = await speakText(content, btnOuvir);
          cachedVoice = cachedAudioUrl ? voiceKey : null;
        });
      } else {
        cachedAudioUrl = await speakText(content, btnOuvir);
        cachedVoice = cachedAudioUrl ? voiceKey : null;
      }
    };

    const btnParar = document.createElement("button");
    btnParar.type = "button";
    btnParar.className = "msg-btn btn-parar";
    btnParar.textContent = "⏹ Parar";
    btnParar.onclick = stopAudio;

    const isProva    = /\bParte A\b/i.test(content);
    const isCorrecao = content.includes("[NOTA:") || /\b(NOTA\s+TOTAL|NOTA\s+FINAL|TOTAL)\s*:/i.test(content);

    const btnPdf = document.createElement("button");
    btnPdf.type = "button";
    btnPdf.className = "msg-btn " + (isProva ? "btn-pdf-prova" : "btn-pdf");
    btnPdf.textContent = isProva ? "📄 PDF Prova" : isCorrecao ? "📄 PDF Correção" : "📄 PDF Aula";
    btnPdf.onclick = () => downloadPDF(content, isProva ? "prova" : isCorrecao ? "correcao" : "aula");

    actions.appendChild(btnOuvir);
    actions.appendChild(btnParar);
    actions.appendChild(btnPdf);
    bubble.appendChild(actions);
  }

  wrap.appendChild(av);
  wrap.appendChild(bubble);

  const container = document.getElementById("messages");
  container.appendChild(wrap);
  container.scrollTop = container.scrollHeight;
}

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function formatMessage(rawText) {
  let text = escapeHtml(rawText);
  text = text.replace(/^(===.+?===)$/gm, '<span class="section-head">$1</span>');
  text = text.replace(/^(── .+──)$/gm, '<span class="section-head">$1</span>');
  text = text.replace(/^(Passo \d+:)/gm, '<span class="step-head">$1</span>');
  text = text.replace(/\[NOTA:([^\]]+)\]/g, '<span class="nota-inline">[NOTA:$1]</span>');
  text = text.replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');
  return text;
}

/* ── SEND MESSAGE ── */
async function sendMessage(overrideText = null) {
  if (isSending) return;

  setTab("aula");
  closeSidebar();

  const textarea = document.getElementById("userInput");
  const typedText = textarea.value.trim();
  const text = overrideText !== null ? overrideText : typedText;

  let userContent = text;
  let displayText = text;

  if (uploadedText) {
    const extraNote = overrideText !== null
      ? (typedText ? `${typedText}\n\n${overrideText}` : overrideText)
      : typedText;

    if (!uploadedIsText && !typedText) {
      renderMessage(
        "assistant",
        `📎 Carregaste **${uploadedName}**, mas ainda não escreveste nem colaste a tua resolução na caixa de texto em baixo.\n\nCola o texto das tuas respostas e volta a clicar em **Enviar para Correção**.`,
        { isSystemNotice: true }
      );
      textarea.focus();
      return;
    }

    if (uploadedIsText) {
      userContent =
        `[RESOLUÇÃO DO ALUNO PARA CORRIGIR — ${uploadedName}]\n\n${uploadedText}\n\n` +
        (extraNote || "Corrige detalhadamente com [NOTA: X/Y pontos] para cada questão/passo e TOTAL: X/20 no final.");
      displayText = typedText
        ? `📎 Resolução enviada (${uploadedName})\n\n${typedText}`
        : `📎 Resolução enviada (${uploadedName})`;
    } else {
      userContent =
        `[RESOLUÇÃO DO ALUNO PARA CORRIGIR — referência: ${uploadedName}]\n\n${extraNote}`;
      displayText = `📎 ${uploadedName}\n\n${typedText}`;
    }
  }

  if (!userContent) return;

  textarea.value = "";
  clearUpload();

  // Guarda o conteúdo real no histórico para contexto futuro e mostra o resumo no chat
  messages.push({ role: "user", content: userContent });
  renderMessage("user", displayText);

  isSending = true;
  showTyping(true);
  setInputDisabled(true);

  try {
    const res = await fetch("/api/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        messages,
        voice: voiceKey,
        audio: autoVoice,
      }),
    });

    const data = await res.json();
    showTyping(false);

    if (!res.ok || data.error) {
      // Remove a última mensagem user falhada para não ficar órfã no histórico
      messages.pop();
      renderMessage(
        "assistant",
        "Erro: " + (data.error || `HTTP ${res.status}`) + " — Verifica a GROQ_API_KEY no ficheiro .env.",
        { isSystemNotice: true }
      );
    } else {
      messages.push({ role: "assistant", content: data.text });
      renderMessage("assistant", data.text, { audioUrl: data.audio_url });

      if (autoVoice && data.audio_url) {
        playAudio(data.audio_url);
      }

      extractAndRecordGrade(data.text);
    }
  } catch (e) {
    showTyping(false);
    messages.pop();
    renderMessage(
      "assistant",
      "Erro de ligação. Verifica se o servidor está a correr e o ficheiro .env tem a GROQ_API_KEY. 🔄",
      { isSystemNotice: true }
    );
  } finally {
    isSending = false;
    setInputDisabled(false);
    document.getElementById("userInput")?.focus();
  }
}

function extractAndRecordGrade(replyText) {
  const match =
    replyText.match(/(?:NOTA\s+TOTAL|NOTA\s+FINAL|TOTAL)[:\s]+(\d+(?:[,.]\d+)?)\s*\/\s*20\b/i) ||
    replyText.match(/\[NOTA:\s*(\d+(?:[,.]\d+)?)\s*\/\s*20(?:\s*(?:pontos|valores))?\]/i);

  if (!match) return;
  const total = parseFloat(match[1].replace(",", "."));
  if (Number.isNaN(total) || total < 0 || total > 20) return;

  const entry = {
    id: Date.now(),
    date: new Date().toLocaleDateString("pt-PT"),
    total,
    max: 20,
    pct: Math.round((total / 20) * 100),
  };
  sessionHistory.push(entry);
  localStorage.setItem("acfes_mat_history", JSON.stringify(sessionHistory));
  renderProgresso();
}

function handleKey(e) {
  if (e.key === "Enter" && e.ctrlKey) {
    e.preventDefault();
    sendMessage();
  }
}

function setInputDisabled(dis) {
  const btn = document.getElementById("btnSend");
  const inp = document.getElementById("userInput");
  if (btn) btn.disabled = dis;
  if (inp) inp.disabled = dis;
}

function showTyping(show) {
  const existing = document.getElementById("typingIndicator");
  if (show && !existing) {
    const wrap = document.createElement("div");
    wrap.className = "typing-wrap";
    wrap.id = "typingIndicator";
    const av = document.createElement("div");
    av.className = "msg-avatar prof-mat";
    av.textContent = "🧮";
    const bubble = document.createElement("div");
    bubble.className = "typing-bubble";
    bubble.innerHTML = `<div class="typing-dots"><span class="typing-label">A calcular</span><div class="dot"></div><div class="dot"></div><div class="dot"></div></div>`;
    wrap.appendChild(av);
    wrap.appendChild(bubble);
    const c = document.getElementById("messages");
    c.appendChild(wrap);
    c.scrollTop = c.scrollHeight;
  } else if (!show && existing) {
    existing.remove();
  }
}

/* ── QUICK ACTIONS ── */
const QUICK_PROMPTS = {
  dicas_mat: "Dá-me as principais dicas estratégicas para o exame ACFES de Matemática: gestão do tempo, como abordar a Parte A (escolha múltipla) vs. Parte B (desenvolvimento), e os erros mais comuns. Lembra que não há calculadora.",
  gerar_prova_mat: "MODO PROVA\nGera uma prova-modelo ACFES M23 completa de Matemática com:\nParte A: 6 questões de escolha múltipla (opções A-E), 1,5 valores cada, cobrindo temas variados do programa.\nParte B: Questão 1 sobre Estatística (3 val.), Questão 2 sobre Funções ou Sucessões (4 val.), Questão 3 com duas alíneas (a e b) sendo que o aluno resolve apenas uma (4 val.).\nTotal 20 valores. SEM calculadora. Todas resolúveis à mão.",
  tema_estatistica: "Vou estudar Estatística Descritiva para o exame ACFES. Apresenta-me os subtemas deste capítulo e pergunta-me por onde quero começar.",
  tema_combinatoria: "Vou estudar Combinatória e Probabilidades para o exame ACFES. Apresenta-me os subtemas e pergunta-me por onde quero começar.",
  tema_funcoes1: "Vou estudar Funções (capítulo 1 — linear, módulo, quadrática, polinomiais, trigonométricas) para o exame ACFES. Apresenta-me os subtemas e pergunta-me por onde quero começar.",
  tema_sucessoes: "Vou estudar Sucessões para o exame ACFES. Apresenta-me os subtemas (monotonia, limites, convergência, progressões) e pergunta-me por onde quero começar.",
  tema_funcoes2: "Vou estudar Funções (capítulo 2 — exponencial, logarítmica, limites, derivadas) para o exame ACFES. Apresenta-me os subtemas e pergunta-me por onde quero começar.",
};

const LESSON_PROMPTS = {
  media_moda_mediana: "Explica-me os conceitos de média, moda e mediana com linguagem clara e acessível. Depois resolve um exemplo passo a passo com um conjunto de dados real. No final, dá-me um exercício semelhante para eu tentar.",
  frequencias: "Explica-me frequências relativas e frequências acumuladas. Mostra-me como preencher uma tabela passo a passo com um exemplo concreto. No final, dá-me um exercício com uma tabela para eu completar.",
  combinacoes: "Explica-me combinações C(n,k) — o que são, a fórmula, e quando se usam. Resolve um exemplo passo a passo. No final, dá-me um exercício prático.",
  probabilidade: "Explica-me probabilidade clássica (casos favoráveis a dividir por casos possíveis). Mostra-me como calcular passo a passo com um exemplo concreto. No final, um exercício para eu resolver.",
  funcao_linear: "Explica-me a função linear f(x) = mx + b: o que é o declive, a ordenada na origem, como calcular zeros e como traçar o gráfico. Exemplo resolvido passo a passo. Exercício no final.",
  funcao_quadratica: "Explica-me a função quadrática f(x) = ax² + bx + c: como encontrar o vértice, os zeros (fórmula resolvente), e o gráfico. Exemplo resolvido passo a passo. Exercício no final.",
  logaritmos: "Explica-me a função logarítmica ln(x): o que é, domínio, propriedades essenciais (ln(1)=0, ln(e)=1, ln(a×b)=ln(a)+ln(b)). Exemplo resolvido passo a passo. Exercício no final.",
  derivadas: "Explica-me as regras de derivação: derivada de uma constante, de x^n, regra do produto, regra do quociente, e regra da cadeia (função composta). Um exemplo resolvido passo a passo para cada regra. Exercício no final.",
  limites_sucessoes: "Explica-me como calcular limites de sucessões, incluindo infinitamente grandes, infinitésimos e sucessões convergentes. Exemplos resolvidos passo a passo. Exercício no final.",
};

function quickAction(key) {
  const prompt = QUICK_PROMPTS[key];
  if (prompt) sendMessage(prompt);
}

function quickLesson(key) {
  const prompt = LESSON_PROMPTS[key];
  if (prompt) sendMessage(prompt);
}

/* ── FILE UPLOAD ── */
function handleFileUpload(input) {
  const file = input.files[0];
  if (!file) return;
  uploadedName = file.name;

  if (file.type === "text/plain" || file.name.toLowerCase().endsWith(".txt")) {
    const reader = new FileReader();
    reader.onload = e => {
      uploadedText = e.target.result || "";
      uploadedIsText = true;
      showUploadPreview(file.name);
      enableCorrigir(true);
    };
    reader.readAsText(file);
  } else {
    uploadedText = `[Ficheiro carregado: ${file.name}]`;
    uploadedIsText = false;
    showUploadPreview(file.name);
    enableCorrigir(true);
    setTab("aula");
    renderMessage(
      "assistant",
      `📎 Recebi o ficheiro **${file.name}**.\n\nPara PDF e imagens, por favor escreve ou cola o texto das tuas respostas na caixa em baixo e depois clica em **Enviar para Correção**. Para ficheiros .txt o conteúdo é lido automaticamente.`,
      { isSystemNotice: true }
    );
  }
  input.value = "";
}

function showUploadPreview(name) {
  const prev = document.getElementById("uploadPreview");
  const nameEl = document.getElementById("uploadPreviewName");
  prev.style.display = "flex";
  nameEl.textContent = "📎 " + name.substring(0, 40);

  const badgeMat = document.getElementById("uploadedNameMat");
  if (badgeMat) {
    badgeMat.textContent = "✅ " + name.substring(0, 18);
    badgeMat.style.display = "block";
  }
}

function clearUpload() {
  uploadedText = "";
  uploadedName = "";
  uploadedIsText = false;
  const prev = document.getElementById("uploadPreview");
  if (prev) prev.style.display = "none";
  const badgeMat = document.getElementById("uploadedNameMat");
  if (badgeMat) badgeMat.style.display = "none";
  enableCorrigir(false);
}

function enableCorrigir(on) {
  const btn = document.getElementById("btnCorrigirMat");
  if (btn) btn.disabled = !on;
}

function submitCorrection() {
  sendMessage("Corrige a minha resolução detalhadamente com [NOTA: X/Y pontos] para cada questão/passo e TOTAL: X/20 no final.");
}

/* ── PDF DOWNLOAD ── */
function downloadPDF(content, kind) {
  const titleMap = {
    prova:    "Prova ACFES M23 — Matemática",
    correcao: "Correção — Prof. Rodrigo",
    aula:     "Aula — Matemática",
  };
  fetch("/api/pdf", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      title:    titleMap[kind] || "ACFES M23 Matemática",
      content,
      subtitle: `${new Date().toLocaleDateString("pt-PT")} · Universidade Aberta`,
      kind,
    }),
  })
  .then(r => {
    if (!r.ok) return r.json().then(d => { alert("Erro PDF: " + (d.error || r.status)); });
    return r.blob();
  })
  .then(blob => {
    if (!blob) return;
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `ACFES_M23_Mat_${kind}_${Date.now()}.pdf`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
  })
  .catch(() => alert("Erro de ligação ao gerar o PDF."));
}

/* ── PROGRESSO ── */
function renderProgresso() {
  const container = document.getElementById("progressoContent");
  if (!container) return;

  if (sessionHistory.length === 0) {
    container.innerHTML = `<div class="empty-state"><div class="empty-icon">📭</div><div>Ainda não tens sessões corrigidas.<br><small>Resolve exercícios → carrega a resolução → recebe nota.</small></div></div>`;
    return;
  }

  const totals = sessionHistory.map(h => h.total);
  const best   = Math.max(...totals);
  const avg    = (totals.reduce((a, b) => a + b, 0) / totals.length).toFixed(1);
  const trend  = totals.length >= 2
    ? (totals[totals.length - 1] >= totals[totals.length - 2] ? "📈 A subir" : "📉 A baixar")
    : "—";

  let html = "";

  if (totals.length >= 2) {
    const W = 280, H = 90, pad = 22;
    const minV = Math.max(0, Math.min(...totals) - 2);
    const maxV = Math.min(20, Math.max(...totals) + 2);
    const sx = i => pad + (i / (totals.length - 1)) * (W - pad * 2);
    const sy = v => H - pad - ((v - minV) / (maxV - minV || 1)) * (H - pad * 2);
    const pts = totals.map((v, i) => `${sx(i)},${sy(v)}`).join(" ");
    const area = `M${sx(0)},${sy(totals[0])} ${totals.slice(1).map((v, i) => `L${sx(i + 1)},${sy(v)}`).join(" ")} L${sx(totals.length - 1)},${H - pad} L${sx(0)},${H - pad} Z`;
    const gridTicks = [0, 5, 10, 15, 20].filter(v => v >= minV && v <= maxV);

    html += `<div class="chart-wrap">
      <div style="font-size:10px;color:var(--text-faint);font-weight:700;letter-spacing:1px;margin-bottom:12px;font-family:sans-serif">EVOLUÇÃO DAS NOTAS</div>
      <svg width="${W}" height="${H}" style="overflow:visible">
        <defs><linearGradient id="cg" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#22d3ee" stop-opacity="0.3"/>
          <stop offset="100%" stop-color="#22d3ee" stop-opacity="0"/>
        </linearGradient></defs>
        ${gridTicks.map(v => `
          <line x1="${pad}" y1="${sy(v)}" x2="${W - pad}" y2="${sy(v)}" stroke="#ffffff10" stroke-width="1"/>
          <text x="${pad - 4}" y="${sy(v) + 3.5}" font-size="9" fill="#ffffff44" text-anchor="end">${v}</text>
        `).join("")}
        <path d="${area}" fill="url(#cg)"/>
        <polyline points="${pts}" fill="none" stroke="#22d3ee" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round"/>
        ${totals.map((v, i) => `<circle cx="${sx(i)}" cy="${sy(v)}" r="4" fill="#22d3ee" stroke="#07101e" stroke-width="2"/>`).join("")}
      </svg>
    </div>`;
  }

  html += `<div class="stats-grid">
    <div class="stat-card"><div class="stat-label">SESSÕES</div><div class="stat-val">${sessionHistory.length}</div></div>
    <div class="stat-card"><div class="stat-label">MELHOR NOTA</div><div class="stat-val">${best}/20</div></div>
    <div class="stat-card"><div class="stat-label">MÉDIA</div><div class="stat-val">${avg}/20</div></div>
    <div class="stat-card"><div class="stat-label">TENDÊNCIA</div><div class="stat-val" style="font-size:14px">${trend}</div></div>
  </div>`;

  [...sessionHistory].reverse().forEach((h, i) => {
    const cls = h.pct >= 70 ? "score-ok" : h.pct >= 50 ? "score-med" : "score-bad";
    html += `<div class="hist-item">
      <div>
        <div class="hist-date">${escapeHtml(h.date)} · Sessão #${sessionHistory.length - i}</div>
        <div class="hist-topic">📐 Matemática</div>
      </div>
      <div class="hist-score ${cls}">${h.total}<span style="font-size:11px;opacity:.6">/20</span></div>
    </div>`;
  });

  html += `<button type="button" onclick="clearHistory()" style="margin-top:8px;background:none;border:1px solid #7f1d1d;color:#f87171;border-radius:8px;padding:6px 16px;cursor:pointer;font-size:11px;font-family:sans-serif">🗑 Apagar histórico</button>`;
  container.innerHTML = html;
}

function clearHistory() {
  if (!confirm("Apagar todo o histórico de notas?")) return;
  sessionHistory = [];
  localStorage.removeItem("acfes_mat_history");
  renderProgresso();
}

/* ── PROGRAMA ── */
const PROGRAMA = {
  title: "📐 Matemática — ACFES M23",
  exam: [
    { label: "Parte A", desc: "6 × Escolha múltipla (A-E)\n1,5 valores cada = 9 valores\nSem desenvolvimento necessário", color: "#7c3aed" },
    { label: "Parte B", desc: "Desenvolvimento obrigatório\nJustificação em todos os passos\n= 11 valores (Q3: só 1 de 2 alíneas)", color: "#0e7490" },
    { label: "Duração", desc: "2 horas exatas\nSEM calculadora permitida\nTinta azul ou preta", color: "#b45309" },
    { label: "Total", desc: "20 valores (200 pontos)\nSem calculadora!\nManuais 10.º, 11.º e 12.º anos", color: "#15803d" },
  ],
  topics: [
    { title: "A. Estatística Descritiva", color: "#0e7490", chips: ["Médias, moda, mediana", "Frequências relativas e acumuladas", "Gráficos de barras", "Variância e desvio padrão"] },
    { title: "B. Combinatória e Probabilidades", color: "#7c3aed", chips: ["Cálculo combinatório", "Permutações e arranjos", "Combinações C(n,k)", "Probabilidade clássica", "Definição axiomática"] },
    { title: "C. Funções (1)", color: "#b45309", chips: ["Função linear", "Função módulo", "Função quadrática", "Funções polinomiais", "Funções trigonométricas"] },
    { title: "D. Sucessões", color: "#15803d", chips: ["Definição e noções gerais", "Monotonia e limitação", "Limites de sucessões", "Progressões aritméticas", "Progressões geométricas"] },
    { title: "E. Funções (2)", color: "#be123c", chips: ["Função exponencial", "Função logarítmica", "Funções racionais", "Limites de funções", "Derivadas — regras", "Derivadas laterais"] },
  ],
};

function renderPrograma() {
  const container = document.getElementById("programaContent");
  if (!container) return;

  container.innerHTML = "";

  const heading = document.createElement("h2");
  heading.className = "tab-title";
  heading.textContent = PROGRAMA.title;
  container.appendChild(heading);

  const examGrid = document.createElement("div");
  examGrid.className = "exam-grid";
  PROGRAMA.exam.forEach(c => {
    const card = document.createElement("div");
    card.className = "exam-card";
    card.style.background = `${c.color}11`;
    card.style.border = `1px solid ${c.color}44`;

    const t = document.createElement("div");
    t.className = "exam-card-title";
    t.style.color = c.color;
    t.textContent = c.label;

    const b = document.createElement("div");
    b.className = "exam-card-body";
    b.textContent = c.desc;

    card.appendChild(t);
    card.appendChild(b);
    examGrid.appendChild(card);
  });
  container.appendChild(examGrid);

  PROGRAMA.topics.forEach(t => {
    const section = document.createElement("div");
    section.className = "prog-section";
    section.style.borderColor = `${t.color}33`;

    const title = document.createElement("div");
    title.className = "prog-title";
    title.style.color = t.color;
    title.textContent = t.title;

    const chipsWrap = document.createElement("div");
    chipsWrap.className = "prog-chips";

    t.chips.forEach(chip => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "prog-chip";
      btn.style.borderColor = `${t.color}55`;
      btn.style.color = `${t.color}cc`;
      btn.title = "Clica para iniciar aula sobre este tema";
      btn.textContent = chip;
      btn.onclick = () => sendMessage(`Explica-me: ${chip} — conceito + exemplo resolvido + exercício para praticar.`);
      chipsWrap.appendChild(btn);
    });

    section.appendChild(title);
    section.appendChild(chipsWrap);
    container.appendChild(section);
  });
}
