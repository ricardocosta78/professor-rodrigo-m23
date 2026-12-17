/* ── STATE ── */
let voiceKey        = localStorage.getItem("voice") || "pt_masculino_duarte";
let voiceSpeed      = parseFloat(localStorage.getItem("voice_speed") || "1") || 1;
let autoVoice       = localStorage.getItem("auto_voice") !== "false";
let messages        = [];
let uiMessages      = [];
let uploadedText    = "";
let uploadedName    = "";
let uploadedIsText  = false;
let isSending       = false;
const CHAT_STORAGE_KEY   = "acfes_mat_chat_v1";
const ERRORS_STORAGE_KEY = "acfes_mat_errors_v1";

let currentTopic    = "Prova Geral";
let sessionHistory  = loadHistory();
let errorNotebook   = loadErrorNotebook();

const CHAPTERS = [
  { id: "A. Estatística", label: "📊 A. Estatística", color: "#0e7490", promptKey: "tema_estatistica", keywords: /estatística|média|moda|mediana|frequênc|variância|desvio padrão|gráfico de barras/i },
  { id: "B. Combinatória", label: "🎲 B. Combinatória", color: "#7c3aed", promptKey: "tema_combinatoria", keywords: /combinatóri|permutaç|arranj|combinaç|c\(n,\s*k\)|probabilidade|laplace|axiomátic/i },
  { id: "C. Funções (1)", label: "📈 C. Funções (1)", color: "#b45309", promptKey: "tema_funcoes1", keywords: /função linear|declive|quadrática|parábola|vértice|resolvente|módulo|polinomi|trigonométric|seno|cosseno/i },
  { id: "D. Sucessões", label: "🔢 D. Sucessões", color: "#15803d", promptKey: "tema_sucessoes", keywords: /sucess[õo]|monotonia|progress[ãa]o aritmética|progress[ãa]o geométrica|infinitésimo|convergent/i },
  { id: "E. Funções (2)", label: "∂ E. Funções (2)", color: "#be123c", promptKey: "tema_funcoes2", keywords: /exponencial|logarítm|\\ln|ln\(|racional|derivad|regra da cadeia|reta tangente|limite de funç/i },
];

function inferTopicFromText(text) {
  if (!text) return null;
  if (/\bParte A\b/i.test(text) && /\bParte B\b/i.test(text)) return "Prova Geral";
  let best = null;
  let bestHits = 0;
  for (const ch of CHAPTERS) {
    const m = text.match(new RegExp(ch.keywords.source, "gi"));
    const hits = m ? m.length : 0;
    if (hits > bestHits) {
      bestHits = hits;
      best = ch.id;
    }
  }
  return best;
}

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

function loadErrorNotebook() {
  try {
    const parsed = JSON.parse(localStorage.getItem(ERRORS_STORAGE_KEY) || "[]");
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveErrorNotebook() {
  try {
    localStorage.setItem(ERRORS_STORAGE_KEY, JSON.stringify(errorNotebook.slice(-50)));
  } catch {}
  updateErrorsBadge();
}

function updateErrorsBadge() {
  const badge = document.getElementById("errorsBadge");
  if (!badge) return;
  const count = errorNotebook.length;
  badge.textContent = String(count);
  badge.style.display = count > 0 ? "inline-flex" : "none";
}

function addErrorEntry(questionText, noteText = "", explicitTopic = null) {
  const cleanQ = String(questionText || "").trim();
  if (!cleanQ) return false;
  const snippet = cleanQ.slice(0, 320);
  if (errorNotebook.some(e => e.question.slice(0, 120) === snippet.slice(0, 120))) {
    return false;
  }
  const topic = explicitTopic || inferTopicFromText(cleanQ + " " + noteText) || currentTopic || "Prova Geral";
  errorNotebook.push({
    id: Date.now() + Math.floor(Math.random() * 1000),
    date: new Date().toLocaleDateString("pt-PT"),
    topic,
    question: snippet,
    note: String(noteText || "").trim().slice(0, 220),
  });
  saveErrorNotebook();
  renderProgresso();
  return true;
}

function maybeAutoRecordError(replyText) {
  const looksWrong =
    replyText.includes("❌") ||
    /(?:resposta|opção)\s+(?:está\s+)?(?:incorret[ao]|errad[ao])|não\s+(?:está\s+corret[ao]|é\s+a\s+opção\s+correta)/i.test(replyText);

  if (!looksWrong) return;

  let sourceQuestion = "";
  for (let i = messages.length - 3; i >= 0; i--) {
    if (messages[i].role === "assistant") {
      sourceQuestion = messages[i].content;
      break;
    }
  }
  if (!sourceQuestion && messages.length >= 2) {
    sourceQuestion = messages[messages.length - 2].content;
  }
  addErrorEntry(sourceQuestion || replyText, replyText);
}

function reviewErrorItem(id) {
  const item = errorNotebook.find(e => e.id === id);
  if (!item) return;
  currentTopic = item.topic || currentTopic;
  sendMessage(
    `Quero rever um erro anterior do meu Caderno de Erros (${item.topic}):\n\n"${item.question}"\n\nExplica brevemente o ponto-chave onde costuma haver erro e dá-me um exercício novo parecido (sem calculadora) para eu confirmar que já domino.`
  );
}

function markErrorMastered(id) {
  errorNotebook = errorNotebook.filter(e => e.id !== id);
  saveErrorNotebook();
  renderProgresso();
}

function saveChatState() {
  try {
    const payload = {
      messages: messages.slice(-40),
      uiMessages: uiMessages.slice(-60),
    };
    localStorage.setItem(CHAT_STORAGE_KEY, JSON.stringify(payload));
  } catch (e) {
    console.warn("Não foi possível guardar a conversa no localStorage:", e);
  }
}

function restoreChatState() {
  try {
    const raw = localStorage.getItem(CHAT_STORAGE_KEY);
    if (!raw) return false;
    const parsed = JSON.parse(raw);
    if (!parsed || !Array.isArray(parsed.uiMessages) || parsed.uiMessages.length === 0) {
      return false;
    }
    messages = Array.isArray(parsed.messages) ? parsed.messages : [];
    uiMessages = parsed.uiMessages;
    uiMessages.forEach(item => {
      renderMessage(item.role, item.content, {
        isSystemNotice: Boolean(item.isSystemNotice),
        isGreeting: Boolean(item.isGreeting),
        skipPersist: true,
      });
    });
    return true;
  } catch {
    return false;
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
  setVoiceSpeed(voiceSpeed, false);
  initMathKeypad();
  updateInputHint();

  renderPrograma();
  renderFormulario();
  renderProgresso();
  updateErrorsBadge();
  initExamTimer();

  if (!restoreChatState()) {
    renderMessage("assistant", GREETING_TEXT, { isGreeting: true, skipPersist: true });
  }
});

window.addEventListener("load", () => {
  // Garante renderização KaTeX caso os scripts defer terminem após DOMContentLoaded
  renderMathInNode(document.getElementById("messages"));
  renderMathInNode(document.getElementById("formularioContent"));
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
  ["aula", "formulario", "progresso", "programa"].forEach(t => {
    const pane = document.getElementById("tab" + cap(t));
    if (pane) pane.style.display = t === tab ? "flex" : "none";
  });
  document.querySelectorAll(".tab[data-tab]").forEach(btn => {
    btn.classList.toggle("active", btn.dataset.tab === tab);
  });
  if (tab === "progresso") renderProgresso();
  if (tab === "formulario") renderMathInNode(document.getElementById("formularioContent"));
}

function cap(s) {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

/* ── VOICE ── */
function saveVoice(key) {
  voiceKey = key;
  localStorage.setItem("voice", key);
}

function setVoiceSpeed(speed, persist = true) {
  const num = Number(speed);
  voiceSpeed = [0.85, 1, 1.15].includes(num) ? num : 1;
  if (persist) localStorage.setItem("voice_speed", String(voiceSpeed));
  if (audio) audio.playbackRate = voiceSpeed;
  document.querySelectorAll(".speed-btn").forEach(btn => {
    btn.classList.toggle("active", Number(btn.dataset.speed) === voiceSpeed);
  });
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
    ? "Enter para enviar (Shift+Enter nova linha) · A voz lê automaticamente as respostas do professor"
    : "Enter para enviar (Shift+Enter nova linha) · Leitura automática desativada (usa 🔊 Ouvir quando quiseres)";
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
  audio.playbackRate = voiceSpeed;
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
  uiMessages = [];
  localStorage.removeItem(CHAT_STORAGE_KEY);
  const container = document.getElementById("messages");
  if (container) container.innerHTML = "";
  renderMessage("assistant", GREETING_TEXT, { isGreeting: true, skipPersist: true });
  setTab("aula");
  closeSidebar();
}

/* ── MESSAGES (RENDERING SEPARADO DO HISTÓRICO DA API) ── */
function renderMessage(role, content, options = {}) {
  const { audioUrl = null, isSystemNotice = false, isGreeting = false, skipPersist = false } = options;

  if (!skipPersist) {
    uiMessages.push({ role, content, isSystemNotice, isGreeting });
    saveChatState();
  }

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
  renderMathInNode(txt);
  bubble.appendChild(txt);

  if (role === "assistant" && !isSystemNotice && !isGreeting) {
    const detectedExprs = extractPlottableFunctions(content);
    if (detectedExprs.length > 0) {
      bubble.appendChild(createFunctionGraphCard(detectedExprs[0], detectedExprs));
    }
  }

  if (role === "assistant" && !isSystemNotice) {
    // Se for uma questão de Escolha Múltipla (A–E), mostra botões interativos
    const mcLetters = !isGreeting ? detectMultipleChoiceOptions(content) : null;
    if (mcLetters) {
      const mcBar = document.createElement("div");
      mcBar.className = "mc-options-bar";
      const mcLabel = document.createElement("span");
      mcLabel.className = "mc-label";
      mcLabel.textContent = "Responder:";
      mcBar.appendChild(mcLabel);

      mcLetters.forEach(letter => {
        const b = document.createElement("button");
        b.type = "button";
        b.className = "mc-btn";
        b.textContent = letter;
        b.onclick = () => {
          mcBar.querySelectorAll(".mc-btn").forEach(x => { x.disabled = true; });
          b.classList.add("selected");
          sendMessage(`A minha resposta é a opção ${letter}.`);
        };
        mcBar.appendChild(b);
      });
      bubble.appendChild(mcBar);
    }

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

    const btnCopy = document.createElement("button");
    btnCopy.type = "button";
    btnCopy.className = "msg-btn btn-subtle";
    btnCopy.textContent = "📋 Copiar";
    btnCopy.onclick = async () => {
      try {
        await navigator.clipboard.writeText(content);
        btnCopy.textContent = "✅ Copiado";
        setTimeout(() => { btnCopy.textContent = "📋 Copiar"; }, 1800);
      } catch {
        alert("Não foi possível copiar automaticamente.");
      }
    };
    actions.appendChild(btnCopy);

    if (!isGreeting) {
      const btnSimpler = document.createElement("button");
      btnSimpler.type = "button";
      btnSimpler.className = "msg-btn btn-quick";
      btnSimpler.textContent = "🤔 Mais simples";
      btnSimpler.onclick = () =>
        sendMessage("Não percebi totalmente a última explicação. Podes explicar de forma ainda mais simples, passo a passo, com um exemplo do quotidiano?");

      const btnAnother = document.createElement("button");
      btnAnother.type = "button";
      btnAnother.className = "msg-btn btn-quick";
      btnAnother.textContent = "✏️ Outro exercício";
      btnAnother.onclick = () =>
        sendMessage("Dá-me outro exercício semelhante ao anterior para eu praticar mais (sem calculadora).");

      const btnSaveErr = document.createElement("button");
      btnSaveErr.type = "button";
      btnSaveErr.className = "msg-btn btn-bookmark";
      btnSaveErr.textContent = "📌 Guardar nos Erros";
      btnSaveErr.onclick = () => {
        const added = addErrorEntry(content, "");
        btnSaveErr.textContent = added ? "✅ Guardado" : "📌 Já guardado";
        btnSaveErr.disabled = true;
      };

      actions.appendChild(btnSimpler);
      actions.appendChild(btnAnother);
      actions.appendChild(btnSaveErr);
    }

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

function renderMathInNode(el) {
  if (!el || typeof window.renderMathInElement !== "function") return;
  try {
    window.renderMathInElement(el, {
      delimiters: [
        { left: "$$", right: "$$", display: true },
        { left: "\\[", right: "\\]", display: true },
        { left: "\\(", right: "\\)", display: false },
        { left: "$", right: "$", display: false },
      ],
      throwOnError: false,
      strict: "ignore",
    });
  } catch (e) {
    console.warn("KaTeX render warning:", e);
  }
}

function formatInlineMarkdown(escapedLine) {
  let out = escapedLine;
  out = out.replace(/\[NOTA:([^\]]+)\]/g, '<span class="nota-inline">[NOTA:$1]</span>');
  out = out.replace(/`([^`\n]+)`/g, '<code class="msg-code">$1</code>');
  out = out.replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');
  out = out.replace(/(^|[^\w*])\*([^*\n]+?)\*(?!\*)/g, '$1<em>$2</em>');
  return out;
}

function renderMarkdownTable(tableLines) {
  const parseCells = row =>
    row.trim().replace(/^\|/, "").replace(/\|$/, "").split("|").map(c => c.trim());

  const headers = parseCells(tableLines[0]);
  const bodyRows = tableLines.slice(2).map(parseCells);

  const ths = headers.map(h => `<th>${formatInlineMarkdown(h)}</th>`).join("");
  const trs = bodyRows
    .map(cols => `<tr>${cols.map(c => `<td>${formatInlineMarkdown(c)}</td>`).join("")}</tr>`)
    .join("");

  return `<div class="table-scroll"><table class="msg-table"><thead><tr>${ths}</tr></thead><tbody>${trs}</tbody></table></div>`;
}

function formatMessage(rawText) {
  // 1. Protege blocos LaTeX para evitar conflito com * e _ do markdown
  const mathTokens = [];
  const stashMath = match => {
    const idx = mathTokens.length;
    mathTokens.push(escapeHtml(match));
    return `@@MATH_${idx}@@`;
  };

  let protectedText = String(rawText)
    .replace(/\$\$[\s\S]+?\$\$/g, stashMath)
    .replace(/\\\[[\s\S]+?\\\]/g, stashMath)
    .replace(/\\\([\s\S]+?\\\)/g, stashMath)
    .replace(/\$(?!\s)([^$\n]+?)(?<!\s)\$/g, stashMath);

  // 2. Escapa HTML no texto normal (protege inequações < > e evita XSS)
  const escaped = escapeHtml(protectedText);
  const lines = escaped.split("\n");
  const htmlParts = [];

  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    const trimmed = line.trim();

    // Tabela Markdown (header + separator + linhas)
    if (
      trimmed.startsWith("|") &&
      trimmed.endsWith("|") &&
      i + 1 < lines.length &&
      /^\|\s*[:\-]+[\s|:\-]*\|$/.test(lines[i + 1].trim())
    ) {
      const tableLines = [lines[i], lines[i + 1]];
      i += 2;
      while (i < lines.length && lines[i].trim().startsWith("|") && lines[i].trim().endsWith("|")) {
        tableLines.push(lines[i]);
        i++;
      }
      htmlParts.push(renderMarkdownTable(tableLines));
      continue;
    }

    if (/^[-*_]{3,}$/.test(trimmed)) {
      htmlParts.push('<hr class="msg-hr">');
    } else if (/^\*{0,2}(===.+===)\*{0,2}$/.test(trimmed)) {
      const clean = trimmed.replace(/^\*{0,2}|\*{0,2}$/g, "");
      htmlParts.push(`<span class="section-head">${clean}</span>`);
    } else if (/^\*{0,2}(── .+──)\*{0,2}$/.test(trimmed)) {
      const clean = trimmed.replace(/^\*{0,2}|\*{0,2}$/g, "");
      htmlParts.push(`<span class="section-head">${clean}</span>`);
    } else if (/^#{1,4}\s+(.+)$/.test(trimmed)) {
      const heading = trimmed.replace(/^#{1,4}\s+/, "");
      htmlParts.push(`<span class="msg-h3">${formatInlineMarkdown(heading)}</span>`);
    } else if (/^\*{0,2}(Passo \d+:)\*{0,2}(.*)$/.test(trimmed)) {
      const m = trimmed.match(/^\*{0,2}(Passo \d+:)\*{0,2}(.*)$/);
      const rest = m[2] ? " " + formatInlineMarkdown(m[2].trim()) : "";
      htmlParts.push(`<span class="step-head">${m[1]}</span>${rest}`);
    } else {
      htmlParts.push(formatInlineMarkdown(line));
    }
    i++;
  }

  let result = htmlParts.join("\n");
  // Restaura blocos LaTeX
  result = result.replace(/@@MATH_(\d+)@@/g, (_, idx) => mathTokens[Number(idx)] || "");
  return result;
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
  const inferred = inferTopicFromText(userContent);
  if (inferred) currentTopic = inferred;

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
      saveChatState();
      renderMessage(
        "assistant",
        "Erro: " + (data.error || `HTTP ${res.status}`) + " — Verifica a GROQ_API_KEY no ficheiro .env.",
        { isSystemNotice: true, skipPersist: true }
      );
    } else {
      messages.push({ role: "assistant", content: data.text });
      renderMessage("assistant", data.text, { audioUrl: data.audio_url });

      if (autoVoice && data.audio_url) {
        playAudio(data.audio_url);
      }

      extractAndRecordGrade(data.text);
      maybeAutoRecordError(data.text);
    }
  } catch (e) {
    showTyping(false);
    messages.pop();
    saveChatState();
    renderMessage(
      "assistant",
      "Erro de ligação. Verifica se o servidor está a correr e o ficheiro .env tem a GROQ_API_KEY. 🔄",
      { isSystemNotice: true, skipPersist: true }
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

  const detectedTopic = inferTopicFromText(replyText) || currentTopic || "Prova Geral";

  const entry = {
    id: Date.now(),
    date: new Date().toLocaleDateString("pt-PT"),
    topic: detectedTopic,
    total,
    max: 20,
    pct: Math.round((total / 20) * 100),
  };
  sessionHistory.push(entry);
  localStorage.setItem("acfes_mat_history", JSON.stringify(sessionHistory));
  renderProgresso();
}

function handleKey(e) {
  if (e.key === "Enter" && !e.shiftKey) {
    e.preventDefault();
    sendMessage();
  }
}

/* ── TECLADO DE SÍMBOLOS MATEMÁTICOS ── */
const KEYPAD_STORAGE_KEY = "acfes_mat_keypad_open";

function initMathKeypad() {
  const isOpen = localStorage.getItem(KEYPAD_STORAGE_KEY) !== "false";
  applyMathKeypadState(isOpen);
}

function toggleMathKeypad() {
  const keypad = document.getElementById("mathKeypad");
  if (!keypad) return;
  const nextOpen = keypad.classList.contains("collapsed");
  localStorage.setItem(KEYPAD_STORAGE_KEY, String(nextOpen));
  applyMathKeypadState(nextOpen);
}

function applyMathKeypadState(open) {
  const keypad = document.getElementById("mathKeypad");
  const btn = document.getElementById("btnToggleKeypad");
  if (keypad) keypad.classList.toggle("collapsed", !open);
  if (btn) btn.classList.toggle("active", open);
}

function insertMathSymbol(symbol, cursorBack = 0) {
  const inp = document.getElementById("userInput");
  if (!inp || inp.disabled) return;
  const start = inp.selectionStart ?? inp.value.length;
  const end = inp.selectionEnd ?? inp.value.length;
  const before = inp.value.slice(0, start);
  const after = inp.value.slice(end);
  inp.value = before + symbol + after;
  const pos = Math.max(0, start + symbol.length - cursorBack);
  inp.focus();
  inp.setSelectionRange(pos, pos);
}

function setInputDisabled(dis) {
  const btn = document.getElementById("btnSend");
  const inp = document.getElementById("userInput");
  if (btn) btn.disabled = dis;
  if (inp) inp.disabled = dis;
}

/* ── DITADO POR MICROFONE (WEB SPEECH API + FALLBACK WHISPER /api/stt) ── */
let speechRec = null;
let mediaRecorder = null;
let recordedChunks = [];
let isRecording = false;

function setMicState(recording, label = null) {
  isRecording = recording;
  const btn = document.getElementById("btnMic");
  if (!btn) return;
  btn.classList.toggle("recording", recording);
  btn.textContent = label || (recording ? "⏹" : "🎤");
  btn.title = recording ? "Parar gravação" : "Ditar pergunta por voz (PT)";
}

function appendDictatedText(text) {
  const inp = document.getElementById("userInput");
  if (!inp || !text) return;
  const cur = inp.value.trim();
  inp.value = cur ? `${cur} ${text.trim()}` : text.trim();
  inp.focus();
}

async function toggleVoiceInput() {
  if (isRecording) {
    if (speechRec) {
      try { speechRec.stop(); } catch {}
    }
    if (mediaRecorder && mediaRecorder.state !== "inactive") {
      mediaRecorder.stop();
    }
    return;
  }

  // 1. Preferência: Web Speech API nativa do browser (instantânea, PT-PT)
  const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (SpeechRecognition) {
    try {
      stopAudio();
      const rec = new SpeechRecognition();
      rec.lang = "pt-PT";
      rec.interimResults = false;
      rec.continuous = false;
      speechRec = rec;

      rec.onstart = () => setMicState(true);
      rec.onresult = event => {
        const transcript = Array.from(event.results)
          .map(r => r[0]?.transcript || "")
          .join(" ")
          .trim();
        appendDictatedText(transcript);
      };
      rec.onerror = event => {
        console.warn("SpeechRecognition error:", event.error);
        setMicState(false);
        speechRec = null;
        if (event.error === "not-allowed") {
          alert("Permissão do microfone negada no browser.");
        }
      };
      rec.onend = () => {
        setMicState(false);
        speechRec = null;
      };
      rec.start();
      return;
    } catch {
      speechRec = null;
    }
  }

  // 2. Fallback: MediaRecorder + Groq Whisper (/api/stt)
  if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
    alert("Este browser não suporta gravação de voz.");
    return;
  }
  try {
    stopAudio();
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    recordedChunks = [];
    mediaRecorder = new MediaRecorder(stream);

    mediaRecorder.ondataavailable = e => {
      if (e.data && e.data.size > 0) recordedChunks.push(e.data);
    };
    mediaRecorder.onstop = async () => {
      stream.getTracks().forEach(t => t.stop());
      setMicState(false, "⏳");
      try {
        const blob = new Blob(recordedChunks, { type: mediaRecorder.mimeType || "audio/webm" });
        const formData = new FormData();
        formData.append("audio", blob, "ditado.webm");
        const res = await fetch("/api/stt", { method: "POST", body: formData });
        const data = await res.json();
        if (!res.ok || data.error) throw new Error(data.error || `HTTP ${res.status}`);
        appendDictatedText(data.text);
      } catch (err) {
        alert("Erro ao transcrever áudio: " + err.message);
      } finally {
        setMicState(false, "🎤");
        mediaRecorder = null;
      }
    };

    mediaRecorder.start();
    setMicState(true);
  } catch (err) {
    setMicState(false);
    alert("Não foi possível aceder ao microfone: " + err.message);
  }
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

function detectMultipleChoiceOptions(text) {
  // Não ativar em provas completas (que têm Parte B ou várias questões numeradas) nem em correções já dadas
  if (/\bParte B\b/i.test(text) || /\[NOTA:/i.test(text)) return null;
  if (/(?:resposta correta|opção correta|alínea correta)\s*(?:é|:)/i.test(text)) return null;

  const letters = ["A", "B", "C", "D", "E"];
  const found = letters.filter(l =>
    new RegExp(`^\\s*(?:\\*\\*)?(?:\\(?${l}[\\)\\.\\-:])(?:\\*\\*)?\\s+\\S`, "m").test(text)
  );
  if (found.length < 4) return null;

  // Verifica se não há múltiplas perguntas com várias opções A)
  const countA = (text.match(/^\s*(?:\*\*)?(?:\(?A[\)\.\-:])(?:\*\*)?\s+\S/gm) || []).length;
  if (countA > 1) return null;

  return found;
}

/* ── QUICK ACTIONS ── */
const QUICK_PROMPTS = {
  dicas_mat: "Dá-me as principais dicas estratégicas para o exame ACFES de Matemática: gestão do tempo, como abordar a Parte A (escolha múltipla) vs. Parte B (desenvolvimento), e os erros mais comuns. Lembra que não há calculadora.",
  escolha_multipla: "MODO ESCOLHA MÚLTIPLA\nLança-me 1 questão de escolha múltipla ao estilo da Parte A do exame ACFES M23 (sem calculadora), com 5 opções em linhas separadas: A), B), C), D) e E). Espera pela minha resposta antes de revelar a solução.",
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
  if (!prompt) return;
  if (key === "gerar_prova_mat") {
    openExamTimer(true);
  }
  sendMessage(prompt);
}

/* ── MODO SIMULADO (TEMPORIZADOR 2H00) ── */
const TIMER_STORAGE_KEY = "acfes_mat_timer_v1";
const EXAM_DURATION_SEC = 2 * 60 * 60; // 7200s = 2h00
let examTimer = {
  visible: false,
  running: false,
  remainingSec: EXAM_DURATION_SEC,
  lastTickMs: null,
  warned30: false,
  warned10: false,
  warnedEnd: false,
};
let examTimerInterval = null;

function initExamTimer() {
  try {
    const raw = localStorage.getItem(TIMER_STORAGE_KEY);
    if (raw) {
      const saved = JSON.parse(raw);
      if (saved && typeof saved.remainingSec === "number") {
        examTimer = { ...examTimer, ...saved };
        if (examTimer.running && examTimer.lastTickMs) {
          const elapsed = Math.floor((Date.now() - examTimer.lastTickMs) / 1000);
          examTimer.remainingSec = Math.max(0, examTimer.remainingSec - elapsed);
          examTimer.lastTickMs = Date.now();
          if (examTimer.remainingSec === 0) examTimer.running = false;
        }
      }
    }
  } catch {
    // ignore corrupt storage
  }
  renderExamTimer();
  if (examTimer.visible && examTimer.running) {
    startTimerLoop();
  }
}

function saveExamTimer() {
  try {
    localStorage.setItem(TIMER_STORAGE_KEY, JSON.stringify(examTimer));
  } catch {}
}

function formatTimerClock(totalSec) {
  const s = Math.max(0, Math.floor(totalSec));
  const hrs = Math.floor(s / 3600);
  const mins = Math.floor((s % 3600) / 60);
  const secs = s % 60;
  return [hrs, mins, secs].map(n => String(n).padStart(2, "0")).join(":");
}

function openExamTimer(autoStart = true) {
  setTab("aula");
  closeSidebar();
  if (!examTimer.visible) {
    examTimer.visible = true;
    if (examTimer.remainingSec <= 0) {
      examTimer.remainingSec = EXAM_DURATION_SEC;
      examTimer.warned30 = false;
      examTimer.warned10 = false;
      examTimer.warnedEnd = false;
    }
  }
  if (autoStart && examTimer.remainingSec > 0) {
    examTimer.running = true;
    examTimer.lastTickMs = Date.now();
    startTimerLoop();
  }
  saveExamTimer();
  renderExamTimer();
}

function toggleExamTimer() {
  if (examTimer.remainingSec <= 0) {
    resetExamTimer();
    return;
  }
  examTimer.running = !examTimer.running;
  examTimer.lastTickMs = examTimer.running ? Date.now() : null;
  if (examTimer.running) {
    startTimerLoop();
  } else {
    stopTimerLoop();
  }
  saveExamTimer();
  renderExamTimer();
}

function resetExamTimer() {
  examTimer.remainingSec = EXAM_DURATION_SEC;
  examTimer.running = true;
  examTimer.lastTickMs = Date.now();
  examTimer.warned30 = false;
  examTimer.warned10 = false;
  examTimer.warnedEnd = false;
  startTimerLoop();
  saveExamTimer();
  renderExamTimer();
}

function closeExamTimer() {
  stopTimerLoop();
  examTimer.visible = false;
  examTimer.running = false;
  examTimer.lastTickMs = null;
  saveExamTimer();
  renderExamTimer();
}

function startTimerLoop() {
  stopTimerLoop();
  examTimerInterval = setInterval(() => {
    if (!examTimer.running) return;
    const now = Date.now();
    const delta = examTimer.lastTickMs ? Math.floor((now - examTimer.lastTickMs) / 1000) : 1;
    if (delta <= 0) return;
    examTimer.lastTickMs = now;
    examTimer.remainingSec = Math.max(0, examTimer.remainingSec - delta);

    if (examTimer.remainingSec <= 1800 && examTimer.remainingSec > 600 && !examTimer.warned30) {
      examTimer.warned30 = true;
      renderMessage("assistant", "⏱ **Aviso de tempo:** Faltam **30 minutos** para terminar o simulado. Reserva tempo para rever a Parte B!", { isSystemNotice: true, skipPersist: true });
    }
    if (examTimer.remainingSec <= 600 && examTimer.remainingSec > 0 && !examTimer.warned10) {
      examTimer.warned10 = true;
      renderMessage("assistant", "⚠️ **Últimos 10 minutos!** Revê os cálculos finais e prepara a tua resolução para entrega.", { isSystemNotice: true, skipPersist: true });
    }
    if (examTimer.remainingSec === 0 && !examTimer.warnedEnd) {
      examTimer.warnedEnd = true;
      examTimer.running = false;
      stopTimerLoop();
      renderMessage("assistant", "🔔 **Tempo terminado (2h00)!** Podes agora carregar ou colar a tua resolução para correção completa com nota de 0 a 20.", { isSystemNotice: true, skipPersist: true });
    }

    saveExamTimer();
    renderExamTimer();
  }, 1000);
}

function stopTimerLoop() {
  if (examTimerInterval) {
    clearInterval(examTimerInterval);
    examTimerInterval = null;
  }
}

function renderExamTimer() {
  const bar = document.getElementById("examTimerBar");
  const clock = document.getElementById("examTimerClock");
  const alertEl = document.getElementById("examTimerAlert");
  const btn = document.getElementById("btnTimerToggle");
  if (!bar || !clock) return;

  bar.style.display = examTimer.visible ? "flex" : "none";
  clock.textContent = formatTimerClock(examTimer.remainingSec);

  bar.classList.remove("timer-warn", "timer-danger", "timer-done");
  let alertTxt = "";
  if (examTimer.remainingSec === 0) {
    bar.classList.add("timer-done");
    alertTxt = "Tempo terminado!";
  } else if (examTimer.remainingSec <= 600) {
    bar.classList.add("timer-danger");
    alertTxt = "Últimos 10 min";
  } else if (examTimer.remainingSec <= 1800) {
    bar.classList.add("timer-warn");
    alertTxt = "Faltam menos de 30 min";
  } else if (!examTimer.running) {
    alertTxt = "Em pausa";
  }
  if (alertEl) alertEl.textContent = alertTxt;
  if (btn) {
    btn.textContent = examTimer.remainingSec === 0
      ? "▶ Novo 2h"
      : (examTimer.running ? "⏸ Pausar" : "▶ Retomar");
  }
}

function quickLesson(key) {
  const prompt = LESSON_PROMPTS[key];
  if (prompt) sendMessage(prompt);
}

/* ── FILE UPLOAD (TXT + PDF + FOTO VIA VISÃO) ── */
async function handleFileUpload(input) {
  const file = input.files[0];
  if (!file) return;
  input.value = "";

  uploadedName = file.name;
  uploadedText = "";
  uploadedIsText = false;
  enableCorrigir(false);

  const isImage = file.type.startsWith("image/") || /\.(png|jpe?g|webp)$/i.test(file.name);
  const thumbUrl = isImage ? URL.createObjectURL(file) : null;

  if (file.type === "text/plain" || file.name.toLowerCase().endsWith(".txt")) {
    const reader = new FileReader();
    reader.onload = e => {
      uploadedText = (e.target.result || "").trim();
      uploadedIsText = Boolean(uploadedText);
      showUploadPreview(file.name, null, uploadedIsText ? "pronto" : "vazio");
      enableCorrigir(uploadedIsText);
    };
    reader.readAsText(file);
    return;
  }

  // PDF ou Imagem -> extração automática no servidor
  showUploadPreview(`A ler ${file.name}…`, thumbUrl, "loading");
  setTab("aula");
  closeSidebar();

  try {
    const formData = new FormData();
    formData.append("file", file);

    const res = await fetch("/api/extract-file", {
      method: "POST",
      body: formData,
    });
    const data = await res.json();

    if (!res.ok || data.error) {
      throw new Error(data.error || `HTTP ${res.status}`);
    }

    if (data.text) {
      uploadedText = data.text;
      uploadedIsText = true;
      showUploadPreview(file.name, thumbUrl, "pronto");
      enableCorrigir(true);

      const snippet = data.text.length > 500 ? data.text.slice(0, 500) + "…" : data.text;
      const sourceLabel = data.source === "image" ? "foto (leitura automática)" : "PDF";
      renderMessage(
        "assistant",
        `📎 Li automaticamente **${file.name}** (${sourceLabel}).\n\n**Texto detetado:**\n${snippet}\n\nConfirma se está correto (podes acrescentar notas em baixo) e clica em **🔍 Enviar para Correção** ou escreve qualquer instrução.`,
        { isSystemNotice: true, skipPersist: true }
      );
    } else {
      uploadedText = `[Ficheiro carregado: ${file.name}]`;
      uploadedIsText = false;
      showUploadPreview(file.name, thumbUrl, "manual");
      enableCorrigir(true);
      renderMessage(
        "assistant",
        `📎 Recebi **${file.name}**. ${data.warning || "Escreve ou cola o texto das tuas respostas na caixa em baixo e clica em **Enviar para Correção**."}`,
        { isSystemNotice: true, skipPersist: true }
      );
    }
  } catch (e) {
    uploadedText = `[Ficheiro carregado: ${file.name}]`;
    uploadedIsText = false;
    showUploadPreview(file.name, thumbUrl, "manual");
    enableCorrigir(true);
    renderMessage(
      "assistant",
      `⚠️ Não consegui ler automaticamente **${file.name}** (${e.message}).\n\nPodes colar ou escrever a tua resolução na caixa em baixo e clicar em **Enviar para Correção**.`,
      { isSystemNotice: true, skipPersist: true }
    );
  }
}

function showUploadPreview(name, thumbUrl = null, status = "pronto") {
  const prev = document.getElementById("uploadPreview");
  const nameEl = document.getElementById("uploadPreviewName");
  const thumbEl = document.getElementById("uploadThumb");

  prev.style.display = "flex";
  const prefix = status === "loading" ? "⏳ " : "📎 ";
  nameEl.textContent = prefix + name.substring(0, 48);

  if (thumbEl) {
    if (thumbUrl) {
      if (thumbEl.dataset.blobUrl && thumbEl.dataset.blobUrl !== thumbUrl) {
        URL.revokeObjectURL(thumbEl.dataset.blobUrl);
      }
      thumbEl.src = thumbUrl;
      thumbEl.dataset.blobUrl = thumbUrl;
      thumbEl.style.display = "block";
    } else if (status !== "loading") {
      thumbEl.style.display = "none";
    }
  }

  const badgeMat = document.getElementById("uploadedNameMat");
  if (badgeMat) {
    badgeMat.textContent = (status === "loading" ? "⏳ " : "✅ ") + name.substring(0, 20);
    badgeMat.style.display = "block";
  }
}

function clearUpload() {
  uploadedText = "";
  uploadedName = "";
  uploadedIsText = false;
  const prev = document.getElementById("uploadPreview");
  if (prev) prev.style.display = "none";
  const thumbEl = document.getElementById("uploadThumb");
  if (thumbEl) {
    if (thumbEl.dataset.blobUrl) {
      URL.revokeObjectURL(thumbEl.dataset.blobUrl);
      delete thumbEl.dataset.blobUrl;
    }
    thumbEl.removeAttribute("src");
    thumbEl.style.display = "none";
  }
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
function downloadPDF(content, kind, customTitle = null) {
  const titleMap = {
    prova:    "Prova ACFES M23 — Matemática",
    correcao: "Correção — Prof. Rodrigo",
    aula:     "Aula — Matemática",
  };
  fetch("/api/pdf", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      title:    customTitle || titleMap[kind] || "ACFES M23 Matemática",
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

function exportSessionPDF() {
  if (!messages || messages.length === 0) {
    alert("Ainda não há mensagens na sessão atual para exportar.");
    return;
  }
  const parts = messages.map((m, idx) => {
    const who = m.role === "user" ? `── ALUNO (Mensagem ${idx + 1}) ──` : `=== PROFESSOR RODRIGO ===`;
    return `${who}\n${m.content}`;
  });
  const combined = parts.join("\n\n---\n\n");
  const hasProva = /\bParte A\b/i.test(combined);
  const hasCorrecao = combined.includes("[NOTA:") || /\bTOTAL\s*:/i.test(combined);
  const kind = hasCorrecao ? "correcao" : hasProva ? "prova" : "aula";
  downloadPDF(combined, kind, `Sessão Completa — ${currentTopic || "Matemática"}`);
}

/* ── PROGRESSO (GLOBAL + POR CAPÍTULO A–E) ── */
function renderProgresso() {
  const container = document.getElementById("progressoContent");
  if (!container) return;

  // Calcula estatísticas por capítulo A–E
  const chapterStats = CHAPTERS.map(ch => {
    const items = sessionHistory.filter(h => h.topic === ch.id);
    const avg = items.length ? items.reduce((s, x) => s + x.total, 0) / items.length : null;
    return { ...ch, count: items.length, avg };
  });

  // Recomendação automática: capítulo ainda não praticado ou com média mais baixa
  const practiced = chapterStats.filter(c => c.count > 0);
  let recommended = chapterStats.find(c => c.count === 0);
  if (!recommended && practiced.length > 0) {
    recommended = [...practiced].sort((a, b) => a.avg - b.avg)[0];
  }

  let html = "";

  if (recommended) {
    const reason = recommended.count === 0
      ? "Ainda não tens sessões corrigidas neste capítulo."
      : `É o capítulo com média mais baixa (${recommended.avg.toFixed(1)}/20).`;
    html += `<div class="recommend-card" style="border-color:${recommended.color}66">
      <div>
        <div class="recommend-kicker">PRÓXIMO FOCO RECOMENDADO</div>
        <div class="recommend-title" style="color:${recommended.color}">${recommended.label}</div>
        <div class="recommend-desc">${reason}</div>
      </div>
      <button type="button" class="recommend-btn" onclick="quickAction('${recommended.promptKey}')">Estudar agora →</button>
    </div>`;
  }

  // Barras de domínio por capítulo
  html += `<div class="topic-progress-card">
    <div class="topic-card-head">DOMÍNIO POR CAPÍTULO (A–E)</div>
    ${chapterStats.map(c => {
      const pct = c.avg !== null ? Math.round((c.avg / 20) * 100) : 0;
      const meta = c.avg !== null ? `${c.avg.toFixed(1)}/20 (${c.count}×)` : "Sem notas";
      const barColor = c.avg === null ? "#1e293b" : c.avg >= 14 ? "#34d399" : c.avg >= 10 ? "#fbbf24" : "#f87171";
      return `<div class="topic-bar-row">
        <div class="topic-bar-top">
          <span class="topic-bar-name">${c.label}</span>
          <span class="topic-bar-meta">${meta}</span>
        </div>
        <div class="topic-bar-track">
          <div class="topic-bar-fill" style="width:${pct}%;background:${barColor}"></div>
        </div>
      </div>`;
    }).join("")}
  </div>`;

  // Secção: Caderno de Erros ("Rever Erros")
  html += `<div class="errors-card">
    <div class="topic-card-head">📌 CADERNO DE ERROS A REVER (${errorNotebook.length})</div>`;

  if (errorNotebook.length === 0) {
    html += `<div class="errors-empty">Sem erros pendentes! Quando errares um exercício ou clicares em <strong>📌 Guardar nos Erros</strong> numa resposta, o exercício aparece aqui para reveres mais tarde.</div>`;
  } else {
    html += [...errorNotebook].reverse().map(err => `
      <div class="error-item">
        <div class="error-item-meta">
          <span class="error-topic-pill">${escapeHtml(err.topic)}</span>
          <span class="error-date">${escapeHtml(err.date)}</span>
        </div>
        <div class="error-snippet">${escapeHtml(err.question.replace(/\s+/g, " ").slice(0, 190))}${err.question.length > 190 ? "…" : ""}</div>
        <div class="error-actions">
          <button type="button" class="err-btn err-review" onclick="reviewErrorItem(${err.id})">🔁 Rever agora</button>
          <button type="button" class="err-btn err-done" onclick="markErrorMastered(${err.id})">✅ Dominado</button>
        </div>
      </div>
    `).join("");
  }
  html += `</div>`;

  if (sessionHistory.length === 0) {
    html += `<div class="empty-state"><div class="empty-icon">📭</div><div>Ainda não tens sessões corrigidas.<br><small>Resolve exercícios → carrega a resolução (ou cola no chat) → recebe nota em 20 valores.</small></div></div>`;
    container.innerHTML = html;
    return;
  }

  const totals = sessionHistory.map(h => h.total);
  const best   = Math.max(...totals);
  const avg    = (totals.reduce((a, b) => a + b, 0) / totals.length).toFixed(1);
  const trend  = totals.length >= 2
    ? (totals[totals.length - 1] >= totals[totals.length - 2] ? "📈 A subir" : "📉 A baixar")
    : "—";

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
    const topicLabel = h.topic || "Prova Geral";
    html += `<div class="hist-item">
      <div>
        <div class="hist-date">${escapeHtml(h.date)} · Sessão #${sessionHistory.length - i}</div>
        <div class="hist-topic">📐 ${escapeHtml(topicLabel)}</div>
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

/* ── EXPORTAR / IMPORTAR BACKUP (.JSON) ── */
function exportBackupJSON() {
  const payload = {
    app: "ACFES_M23_MATEMATICA",
    version: 1,
    exportedAt: new Date().toISOString(),
    sessionHistory,
    errorNotebook,
    chat: {
      messages: messages.slice(-40),
      uiMessages: uiMessages.slice(-60),
    },
    preferences: {
      voice: voiceKey,
      voiceSpeed,
      autoVoice,
    },
  };

  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const stamp = new Date().toISOString().slice(0, 10);
  const a = document.createElement("a");
  a.href = url;
  a.download = `ACFES_M23_Backup_${stamp}.json`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

function importBackupJSON(input) {
  const file = input.files[0];
  if (!file) return;
  input.value = "";

  const reader = new FileReader();
  reader.onload = e => {
    try {
      const data = JSON.parse(e.target.result || "{}");
      if (!data || data.app !== "ACFES_M23_MATEMATICA") {
        throw new Error("Ficheiro não reconhecido como backup desta aplicação.");
      }

      const histCount = Array.isArray(data.sessionHistory) ? data.sessionHistory.length : 0;
      const errCount  = Array.isArray(data.errorNotebook) ? data.errorNotebook.length : 0;
      const msgCount  = Array.isArray(data.chat?.uiMessages) ? data.chat.uiMessages.length : 0;

      if (!confirm(`Importar este backup?\n\n• ${histCount} sessões corrigidas\n• ${errCount} itens no Caderno de Erros\n• ${msgCount} mensagens de conversa\n\nIsto substitui os dados atuais neste browser.`)) {
        return;
      }

      if (Array.isArray(data.sessionHistory)) {
        sessionHistory = data.sessionHistory;
        localStorage.setItem("acfes_mat_history", JSON.stringify(sessionHistory));
      }
      if (Array.isArray(data.errorNotebook)) {
        errorNotebook = data.errorNotebook;
        saveErrorNotebook();
      }
      if (data.preferences) {
        if (data.preferences.voice) {
          saveVoice(data.preferences.voice);
          const vs = document.getElementById("voiceSelect");
          if (vs) vs.value = voiceKey;
        }
        if (typeof data.preferences.voiceSpeed === "number") {
          setVoiceSpeed(data.preferences.voiceSpeed, true);
        }
        if (typeof data.preferences.autoVoice === "boolean") {
          saveAutoVoice(data.preferences.autoVoice);
          const at = document.getElementById("autoVoiceToggle");
          if (at) at.checked = autoVoice;
        }
      }
      if (data.chat && Array.isArray(data.chat.uiMessages)) {
        messages = Array.isArray(data.chat.messages) ? data.chat.messages : [];
        uiMessages = data.chat.uiMessages;
        saveChatState();
        const container = document.getElementById("messages");
        if (container) {
          container.innerHTML = "";
          if (uiMessages.length > 0) {
            uiMessages.forEach(item => {
              renderMessage(item.role, item.content, {
                isSystemNotice: Boolean(item.isSystemNotice),
                isGreeting: Boolean(item.isGreeting),
                skipPersist: true,
              });
            });
          } else {
            renderMessage("assistant", GREETING_TEXT, { isGreeting: true, skipPersist: true });
          }
        }
      }

      renderProgresso();
      updateErrorsBadge();
      alert("Backup importado com sucesso!");
    } catch (err) {
      alert("Erro ao importar backup: " + err.message);
    }
  };
  reader.readAsText(file);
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

/* ── FORMULÁRIO DE BOLSO (ACFES M23) ── */
const FORMULARIO_SECTIONS = [
  {
    chapter: "A. Estatística Descritiva",
    color: "#0e7490",
    items: [
      { name: "Média aritmética", math: "$$\\bar{x} = \\frac{x_1 + x_2 + \\dots + x_n}{n}$$", note: "Soma dos valores dividida pelo total de observações." },
      { name: "Variância e Desvio Padrão", math: "$$s^2 = \\frac{\\sum (x_i - \\bar{x})^2}{n - 1}, \\quad s = \\sqrt{s^2}$$", note: "Mede a dispersão dos dados em torno da média." },
      { name: "Frequência relativa", math: "$$f_i = \\frac{n_i}{N}, \\quad \\sum f_i = 1\\;(100\\%)$$", note: "A frequência acumulada soma todas as frequências até à classe atual." },
    ],
  },
  {
    chapter: "B. Combinatória e Probabilidades",
    color: "#7c3aed",
    items: [
      { name: "Permutações e Arranjos", math: "$$P_n = n!, \\qquad A_n^k = \\frac{n!}{(n-k)!}$$", note: "Usar quando a ORDEM importa." },
      { name: "Combinações C(n,k)", math: "$$C(n,k) = \\binom{n}{k} = \\frac{n!}{k!(n-k)!}$$", note: "Usar quando a ORDEM NÃO importa (grupos, comissões, cartas)." },
      { name: "Probabilidade (Laplace e Regras)", math: "$$P(A) = \\frac{\\text{casos favoráveis}}{\\text{casos possíveis}}, \\quad P(\\bar{A}) = 1 - P(A)$$", note: "União: \\(P(A \\cup B) = P(A) + P(B) - P(A \\cap B)\\)." },
    ],
  },
  {
    chapter: "C. Funções (1)",
    color: "#b45309",
    items: [
      { name: "Função Linear e Declive", math: "$$f(x) = mx + b, \\qquad m = \\frac{y_2 - y_1}{x_2 - x_1}$$", note: "Zero em \\(x = -b/m\\); ordenada na origem em \\((0, b)\\)." },
      { name: "Fórmula Resolvente (Quadrática)", math: "$$ax^2 + bx + c = 0 \\implies x = \\frac{-b \\pm \\sqrt{b^2 - 4ac}}{2a}$$", note: "Se \\(\\Delta > 0\\): 2 zeros; \\(\\Delta = 0\\): 1 zero; \\(\\Delta < 0\\): sem zeros reais." },
      { name: "Vértice da Parábola", math: "$$V = \\left(-\\frac{b}{2a},\\; f\\left(-\\frac{b}{2a}\\right)\\right)$$", note: "Concavidade voltada para cima se \\(a > 0\\), para baixo se \\(a < 0\\)." },
      { name: "Ângulos Notáveis (Sem Calculadora)", math: "$$\\sin\\frac{\\pi}{6}=\\frac{1}{2},\\; \\sin\\frac{\\pi}{4}=\\frac{\\sqrt{2}}{2},\\; \\sin\\frac{\\pi}{3}=\\frac{\\sqrt{3}}{2}$$", note: "Identidade fundamental: \\(\\sin^2 x + \\cos^2 x = 1\\)." },
    ],
  },
  {
    chapter: "D. Sucessões",
    color: "#15803d",
    items: [
      { name: "Progressão Aritmética (PA)", math: "$$u_n = u_1 + (n-1)r, \\qquad S_n = \\frac{u_1 + u_n}{2}\\cdot n$$", note: "Diferença constante \\(r = u_{n+1} - u_n\\)." },
      { name: "Progressão Geométrica (PG)", math: "$$u_n = u_1 \\cdot r^{n-1}, \\qquad S_n = u_1\\frac{1 - r^n}{1 - r}\\;(r \\neq 1)$$", note: "Razão constante \\(r = u_{n+1} / u_n\\)." },
      { name: "Limites Notáveis de Sucessões", math: "$$\\lim\\left(1 + \\frac{k}{n}\\right)^n = e^k, \\qquad \\lim \\frac{1}{n^p} = 0\\;(p>0)$$", note: "Crescente se \\(u_{n+1} - u_n > 0\\); decrescente se \\(< 0\\)." },
    ],
  },
  {
    chapter: "E. Funções (2) — Exponencial, Logaritmo e Derivadas",
    color: "#be123c",
    items: [
      { name: "Propriedades dos Logaritmos", math: "$$\\ln(a\\cdot b)=\\ln a + \\ln b, \\quad \\ln\\left(\\frac{a}{b}\\right)=\\ln a - \\ln b, \\quad \\ln(a^k)=k\\ln a$$", note: "Domínio: \\(x > 0\\). \\(\\ln(1) = 0\\), \\(\\ln(e) = 1\\), \\(e^{\\ln x} = x\\)." },
      { name: "Derivadas Básicas", math: "$$(x^n)' = nx^{n-1}, \\quad (e^x)' = e^x, \\quad (\\ln x)' = \\frac{1}{x}$$", note: "Constante: \\(c' = 0\\); \\((\\sin x)' = \\cos x\\); \\((\\cos x)' = -\\sin x\\)." },
      { name: "Regras de Derivação", math: "$$(u\\cdot v)' = u'v + uv', \\qquad \\left(\\frac{u}{v}\\right)' = \\frac{u'v - uv'}{v^2}$$", note: "Regra da cadeia: \\((f(g(x)))' = f'(g(x))\\cdot g'(x)\\)." },
      { name: "Reta Tangente e Limites Notáveis", math: "$$y - f(a) = f'(a)(x - a), \\qquad \\lim_{x\\to 0}\\frac{e^x - 1}{x} = 1$$", note: "Também útil: \\(\\lim_{x\\to 0}\\frac{\\sin x}{x} = 1\\)." },
    ],
  },
];

function renderFormulario(filterText = "") {
  const container = document.getElementById("formularioContent");
  if (!container) return;

  const q = filterText.trim().toLowerCase();
  let searchInput = document.getElementById("formulaSearch");
  let bodyWrap = document.getElementById("formulaSectionsWrap");

  if (!searchInput) {
    container.innerHTML = "";
    const header = document.createElement("div");
    header.className = "formula-header";
    header.innerHTML = `
      <div>
        <h2 class="tab-title" style="margin-bottom:4px">📐 Formulário Essencial — ACFES M23</h2>
        <div class="formula-sub">Fórmulas a memorizar para o exame (sem calculadora) · Clica em "Praticar" para treinar cada uma</div>
      </div>
    `;

    searchInput = document.createElement("input");
    searchInput.type = "search";
    searchInput.id = "formulaSearch";
    searchInput.className = "formula-search";
    searchInput.placeholder = "Filtrar fórmula (ex.: derivada, vértice, logaritmo, combinações)…";
    searchInput.oninput = e => renderFormulario(e.target.value);

    bodyWrap = document.createElement("div");
    bodyWrap.id = "formulaSectionsWrap";

    container.appendChild(header);
    container.appendChild(searchInput);
    container.appendChild(bodyWrap);
  }

  bodyWrap.innerHTML = "";
  let totalShown = 0;

  FORMULARIO_SECTIONS.forEach(sec => {
    const matched = sec.items.filter(it =>
      !q ||
      sec.chapter.toLowerCase().includes(q) ||
      it.name.toLowerCase().includes(q) ||
      it.note.toLowerCase().includes(q)
    );
    if (matched.length === 0) return;
    totalShown += matched.length;

    const sectionEl = document.createElement("div");
    sectionEl.className = "prog-section";
    sectionEl.style.borderColor = `${sec.color}33`;

    const titleEl = document.createElement("div");
    titleEl.className = "prog-title";
    titleEl.style.color = sec.color;
    titleEl.textContent = sec.chapter;
    sectionEl.appendChild(titleEl);

    const grid = document.createElement("div");
    grid.className = "formula-grid";

    matched.forEach(item => {
      const card = document.createElement("div");
      card.className = "formula-card";
      card.style.borderColor = `${sec.color}44`;

      const top = document.createElement("div");
      top.className = "formula-card-top";

      const name = document.createElement("div");
      name.className = "formula-name";
      name.textContent = item.name;

      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "formula-practice-btn";
      btn.textContent = "Praticar →";
      btn.onclick = () =>
        sendMessage(`Quero treinar "${item.name}" (${sec.chapter}). Relembra rapidamente a fórmula, resolve um exemplo simples sem calculadora e dá-me um exercício para praticar.`);

      top.appendChild(name);
      top.appendChild(btn);

      const mathEl = document.createElement("div");
      mathEl.className = "formula-math";
      mathEl.textContent = item.math;

      const noteEl = document.createElement("div");
      noteEl.className = "formula-note";
      noteEl.textContent = item.note;

      card.appendChild(top);
      card.appendChild(mathEl);
      card.appendChild(noteEl);
      grid.appendChild(card);
    });

    sectionEl.appendChild(grid);
    bodyWrap.appendChild(sectionEl);
  });

  if (totalShown === 0) {
    bodyWrap.innerHTML = `<div class="empty-state"><div class="empty-icon">🔎</div><div>Nenhuma fórmula encontrada para "<strong>${escapeHtml(filterText)}</strong>".</div></div>`;
  } else {
    renderMathInNode(bodyWrap);
  }
}

/* ── GRÁFICOS INTERATIVOS DE FUNÇÕES (PARSER SEGURO + SVG) ── */
function normalizeGraphExpr(raw) {
  let s = String(raw || "").trim();
  s = s.replace(/\\\(|\\\)|\\\[|\\\]|\$\$/g, "").replace(/\$/g, "");
  s = s.replace(/^(?:[fghpFGH]\s*\(\s*x\s*\)|y)\s*=\s*/i, "");
  s = s.replace(/\\(?:left|right|displaystyle)/g, "");
  for (let k = 0; k < 4; k++) {
    const next = s.replace(/\\(?:d|t)?frac\{([^{}]+)\}\{([^{}]+)\}/g, "(($1)/($2))");
    if (next === s) break;
    s = next;
  }
  s = s.replace(/\\sqrt\{([^{}]+)\}/g, "sqrt($1)");
  s = s.replace(/\\(ln|log|sin|cos|tan|sen|tg|exp|abs)\b/g, "$1");
  s = s.replace(/\\cdot|\\times/g, "*").replace(/\\pi/g, "pi");
  s = s.replace(/−|–|—/g, "-").replace(/×|·/g, "*").replace(/÷/g, "/");
  s = s.replace(/√\s*\(/g, "sqrt(").replace(/√\s*([0-9a-zA-Z]+)/g, "sqrt($1)");
  s = s.replace(/²/g, "^2").replace(/³/g, "^3");
  s = s.replace(/π/g, "pi");
  s = s.replace(/\^\{([^{}]+)\}/g, "^($1)");
  s = s.replace(/(\d),(\d)/g, "$1.$2");
  s = s.replace(/\|([^|]+)\|/g, "abs($1)");
  s = s.replace(/[.,;:\s]+$/, "").trim();
  return s;
}

function compileMathExpr(rawExpr) {
  const expr = normalizeGraphExpr(rawExpr);
  if (!expr || expr.length > 120) return null;

  const tokens = [];
  let i = 0;
  const funcs = new Set(["abs", "sqrt", "ln", "log", "exp", "sin", "cos", "tan", "sen", "tg"]);

  while (i < expr.length) {
    const ch = expr[i];
    if (/\s/.test(ch)) { i++; continue; }
    if (/[0-9.]/.test(ch)) {
      let num = "";
      while (i < expr.length && /[0-9.]/.test(expr[i])) num += expr[i++];
      const val = parseFloat(num);
      if (Number.isNaN(val)) return null;
      tokens.push({ type: "num", value: val });
      continue;
    }
    if (/[a-zA-Z]/.test(ch)) {
      let id = "";
      while (i < expr.length && /[a-zA-Z]/.test(expr[i])) id += expr[i++];
      const low = id.toLowerCase();
      if (low === "x") {
        tokens.push({ type: "var", value: "x" });
      } else if (low === "e") {
        tokens.push({ type: "num", value: Math.E });
      } else if (low === "pi") {
        tokens.push({ type: "num", value: Math.PI });
      } else if (funcs.has(low)) {
        tokens.push({ type: "fn", value: low });
      } else {
        return null;
      }
      continue;
    }
    if ("+-*/^()".includes(ch)) {
      tokens.push({ type: ch === "(" || ch === ")" ? "paren" : "op", value: ch });
      i++;
      continue;
    }
    return null;
  }

  if (tokens.length === 0) return null;

  const expanded = [];
  for (let j = 0; j < tokens.length; j++) {
    const cur = tokens[j];
    const prev = expanded[expanded.length - 1];
    if (prev) {
      const prevEndsVal = prev.type === "num" || prev.type === "var" || (prev.type === "paren" && prev.value === ")");
      const curStartsVal = cur.type === "var" || cur.type === "fn" || (cur.type === "paren" && cur.value === "(") || (cur.type === "num" && prev.type === "var");
      if (prevEndsVal && curStartsVal) {
        expanded.push({ type: "op", value: "*" });
      }
    }
    expanded.push(cur);
  }

  let pos = 0;
  const peek = () => expanded[pos];
  const consume = () => expanded[pos++];

  function parseAddSub() {
    let node = parseMulDiv();
    if (!node) return null;
    while (peek() && peek().type === "op" && (peek().value === "+" || peek().value === "-")) {
      const op = consume().value;
      const right = parseMulDiv();
      if (!right) return null;
      node = { op, left: node, right };
    }
    return node;
  }

  function parseMulDiv() {
    let node = parseUnary();
    if (!node) return null;
    while (peek() && peek().type === "op" && (peek().value === "*" || peek().value === "/")) {
      const op = consume().value;
      const right = parseUnary();
      if (!right) return null;
      node = { op, left: node, right };
    }
    return node;
  }

  function parseUnary() {
    if (peek() && peek().type === "op" && (peek().value === "+" || peek().value === "-")) {
      const op = consume().value;
      const operand = parseUnary();
      if (!operand) return null;
      return op === "-" ? { op: "neg", operand } : operand;
    }
    return parsePow();
  }

  function parsePow() {
    let base = parsePrimary();
    if (!base) return null;
    if (peek() && peek().type === "op" && peek().value === "^") {
      consume();
      const expNode = parseUnary();
      if (!expNode) return null;
      return { op: "^", left: base, right: expNode };
    }
    return base;
  }

  function parsePrimary() {
    const t = peek();
    if (!t) return null;
    if (t.type === "num") { consume(); return { lit: t.value }; }
    if (t.type === "var") { consume(); return { var: "x" }; }
    if (t.type === "fn") {
      const fnName = consume().value;
      let arg = null;
      if (peek() && peek().type === "paren" && peek().value === "(") {
        consume();
        arg = parseAddSub();
        if (!arg || !peek() || peek().value !== ")") return null;
        consume();
      } else {
        arg = parsePrimary();
      }
      return arg ? { fn: fnName, arg } : null;
    }
    if (t.type === "paren" && t.value === "(") {
      consume();
      const inner = parseAddSub();
      if (!inner || !peek() || peek().value !== ")") return null;
      consume();
      return inner;
    }
    return null;
  }

  const ast = parseAddSub();
  if (!ast || pos !== expanded.length) return null;

  function evalAst(node, x) {
    if ("lit" in node) return node.lit;
    if ("var" in node) return x;
    if (node.op === "neg") return -evalAst(node.operand, x);
    if (node.fn) {
      const v = evalAst(node.arg, x);
      switch (node.fn) {
        case "abs": return Math.abs(v);
        case "sqrt": return v < 0 ? NaN : Math.sqrt(v);
        case "ln": return v <= 0 ? NaN : Math.log(v);
        case "log": return v <= 0 ? NaN : Math.log10(v);
        case "exp": return Math.exp(v);
        case "sin": case "sen": return Math.sin(v);
        case "cos": return Math.cos(v);
        case "tan": case "tg": return Math.tan(v);
        default: return NaN;
      }
    }
    const l = evalAst(node.left, x);
    const r = evalAst(node.right, x);
    switch (node.op) {
      case "+": return l + r;
      case "-": return l - r;
      case "*": return l * r;
      case "/": return Math.abs(r) < 1e-12 ? NaN : l / r;
      case "^": return Math.pow(l, r);
      default: return NaN;
    }
  }

  const fn = x => {
    const y = evalAst(ast, x);
    return Number.isFinite(y) ? y : NaN;
  };

  let validSamples = 0;
  for (let s = -10; s <= 10; s += 0.5) {
    if (Number.isFinite(fn(s))) validSamples++;
  }
  if (validSamples < 3) return null;

  return { expr, fn };
}

function extractPlottableFunctions(text) {
  const candidates = [];
  const seen = new Set();
  const regex = /(?:[fgh]\s*\(\s*x\s*\)|y)\s*=\s*([^\n,;]+)/gi;
  let m;
  while ((m = regex.exec(text)) !== null) {
    let raw = m[1].split(/\\\)|\\\]|\$|(?:\s+(?:e|para|onde|com|tem|passa|é|no|na)\b)/i)[0].trim();
    const compiled = compileMathExpr(raw);
    if (compiled && compiled.expr.includes("x") && !seen.has(compiled.expr)) {
      seen.add(compiled.expr);
      candidates.push(compiled.expr);
      if (candidates.length >= 3) break;
    }
  }
  return candidates;
}

function createFunctionGraphCard(initialExpr, suggestions = [], isStandalone = false) {
  const card = document.createElement("div");
  card.className = "graph-card";

  let currentExpr = initialExpr || "x^2 - 4";
  let range = 8;

  const head = document.createElement("div");
  head.className = "graph-head";
  head.innerHTML = `<span class="graph-title">📈 Gráfico Interativo</span>`;

  const controls = document.createElement("div");
  controls.className = "graph-controls";

  const btnIn = document.createElement("button");
  btnIn.type = "button"; btnIn.className = "graph-ctrl-btn"; btnIn.textContent = "＋"; btnIn.title = "Ampliar";
  btnIn.onclick = () => { range = Math.max(2, Math.round(range * 0.65)); draw(); };

  const btnOut = document.createElement("button");
  btnOut.type = "button"; btnOut.className = "graph-ctrl-btn"; btnOut.textContent = "－"; btnOut.title = "Afastar";
  btnOut.onclick = () => { range = Math.min(40, Math.round(range * 1.5)); draw(); };

  const btnReset = document.createElement("button");
  btnReset.type = "button"; btnReset.className = "graph-ctrl-btn"; btnReset.textContent = "↺"; btnReset.title = "Repor escala";
  btnReset.onclick = () => { range = 8; draw(); };

  controls.append(btnIn, btnOut, btnReset);
  head.appendChild(controls);

  const inputRow = document.createElement("div");
  inputRow.className = "graph-input-row";
  const prefix = document.createElement("span");
  prefix.className = "graph-fx-label";
  prefix.textContent = "f(x) =";
  const exprInput = document.createElement("input");
  exprInput.type = "text";
  exprInput.className = "graph-expr-input";
  exprInput.value = currentExpr;
  exprInput.placeholder = "ex.: x^2 - 4x + 3, ln(x), |x-2|, e^x";
  exprInput.onkeydown = e => { if (e.key === "Enter") { e.preventDefault(); currentExpr = exprInput.value; draw(); } };
  const btnDraw = document.createElement("button");
  btnDraw.type = "button";
  btnDraw.className = "graph-draw-btn";
  btnDraw.textContent = "Desenhar";
  btnDraw.onclick = () => { currentExpr = exprInput.value; draw(); };
  inputRow.append(prefix, exprInput, btnDraw);

  const chipList = suggestions.length > 1
    ? suggestions
    : (isStandalone ? ["2x + 1", "x^2 - 4", "|x - 2|", "e^x", "ln(x)", "1/(x - 1)", "sin(x)"] : []);

  let chipsRow = null;
  if (chipList.length > 0) {
    chipsRow = document.createElement("div");
    chipsRow.className = "graph-chips";
    chipList.forEach(ex => {
      const c = document.createElement("button");
      c.type = "button";
      c.className = "graph-chip";
      c.textContent = `f(x) = ${ex}`;
      c.onclick = () => { currentExpr = ex; exprInput.value = ex; draw(); };
      chipsRow.appendChild(c);
    });
  }

  const svgWrap = document.createElement("div");
  svgWrap.className = "graph-svg-wrap";

  const infoRow = document.createElement("div");
  infoRow.className = "graph-info";

  card.append(head, inputRow);
  if (chipsRow) card.appendChild(chipsRow);
  card.append(svgWrap, infoRow);

  function draw() {
    const compiled = compileMathExpr(currentExpr);
    if (!compiled) {
      svgWrap.innerHTML = `<div class="graph-error">Expressão inválida ou simbólica. Usa apenas <code>x</code> e números (ex.: <code>2x + 1</code>, <code>x^2 - 4</code>, <code>ln(x)</code>).</div>`;
      infoRow.textContent = "";
      return;
    }

    const W = 420, H = 220, pad = 26;
    const xMin = -range, xMax = range;
    const yMin = -range * 0.65, yMax = range * 0.65;
    const sx = x => pad + ((x - xMin) / (xMax - xMin)) * (W - pad * 2);
    const sy = y => H - pad - ((y - yMin) / (yMax - yMin)) * (H - pad * 2);
    const invSx = px => xMin + ((px - pad) / (W - pad * 2)) * (xMax - xMin);

    const step = range <= 4 ? 1 : range <= 10 ? 2 : range <= 20 ? 5 : 10;
    let gridSvg = "";
    for (let gx = Math.ceil(xMin / step) * step; gx <= xMax; gx += step) {
      const px = sx(gx);
      gridSvg += `<line x1="${px}" y1="${pad}" x2="${px}" y2="${H - pad}" stroke="#ffffff12" stroke-width="1"/>`;
      if (gx !== 0) {
        gridSvg += `<text x="${px}" y="${sy(0) + 12}" font-size="8.5" fill="#7a9cc0" text-anchor="middle">${gx}</text>`;
      }
    }
    for (let gy = Math.ceil(yMin / step) * step; gy <= yMax; gy += step) {
      const py = sy(gy);
      gridSvg += `<line x1="${pad}" y1="${py}" x2="${W - pad}" y2="${py}" stroke="#ffffff12" stroke-width="1"/>`;
      if (gy !== 0) {
        gridSvg += `<text x="${sx(0) - 5}" y="${py + 3}" font-size="8.5" fill="#7a9cc0" text-anchor="end">${gy}</text>`;
      }
    }

    const N = 320;
    const segments = [];
    let curSeg = [];
    const zeros = [];
    let prevX = null, prevY = null;

    for (let k = 0; k <= N; k++) {
      const x = xMin + (k / N) * (xMax - xMin);
      const y = compiled.fn(x);
      const inBounds = Number.isFinite(y) && y >= yMin - range * 1.5 && y <= yMax + range * 1.5;

      if (prevY !== null && Number.isFinite(y) && Math.abs(y - prevY) < range * 1.2) {
        if (Math.abs(y) < 1e-4) {
          zeros.push(x);
        } else if ((prevY < 0 && y > 0) || (prevY > 0 && y < 0)) {
          let a = prevX, b = x, fa = prevY;
          for (let it = 0; it < 16; it++) {
            const mid = (a + b) / 2;
            const fm = compiled.fn(mid);
            if (!Number.isFinite(fm)) break;
            if ((fa < 0 && fm < 0) || (fa > 0 && fm > 0)) { a = mid; fa = fm; } else { b = mid; }
          }
          const z = (a + b) / 2;
          if (Math.abs(compiled.fn(z)) < 0.05) zeros.push(z);
        }
      }

      if (inBounds) {
        if (prevY !== null && Math.abs(y - prevY) > range * 1.8) {
          if (curSeg.length > 1) segments.push(curSeg);
          curSeg = [];
        }
        curSeg.push(`${sx(x).toFixed(1)},${sy(y).toFixed(1)}`);
      } else if (curSeg.length > 1) {
        segments.push(curSeg);
        curSeg = [];
      }
      prevX = x;
      prevY = Number.isFinite(y) ? y : null;
    }
    if (curSeg.length > 1) segments.push(curSeg);

    const cleanZeros = [];
    zeros.forEach(z => {
      const rounded = Math.abs(z) < 1e-3 ? 0 : Number(z.toFixed(2));
      if (!cleanZeros.some(u => Math.abs(u - rounded) < 0.08)) cleanZeros.push(rounded);
    });

    const y0 = compiled.fn(0);
    const hasY0 = Number.isFinite(y0) && y0 >= yMin && y0 <= yMax;

    const clipId = "gclip_" + Math.random().toString(36).slice(2, 8);
    const pathsSvg = segments
      .map(pts => `<polyline points="${pts.join(" ")}" fill="none" stroke="#22d3ee" stroke-width="2.2" stroke-linejoin="round"/>`)
      .join("");

    const zeroDots = cleanZeros
      .slice(0, 6)
      .map(z => `<circle cx="${sx(z).toFixed(1)}" cy="${sy(0).toFixed(1)}" r="3.8" fill="#fbbf24" stroke="#07101e" stroke-width="1.5"/>`)
      .join("");

    const y0Dot = hasY0
      ? `<circle cx="${sx(0).toFixed(1)}" cy="${sy(y0).toFixed(1)}" r="3.8" fill="#34d399" stroke="#07101e" stroke-width="1.5"/>`
      : "";

    svgWrap.innerHTML = `
      <svg viewBox="0 0 ${W} ${H}" class="graph-svg" role="img" aria-label="Gráfico de f(x) = ${escapeHtml(compiled.expr)}">
        <defs><clipPath id="${clipId}"><rect x="${pad}" y="${pad}" width="${W - pad * 2}" height="${H - pad * 2}"/></clipPath></defs>
        ${gridSvg}
        <line x1="${pad}" y1="${sy(0)}" x2="${W - pad}" y2="${sy(0)}" stroke="#94a3b8" stroke-width="1.3"/>
        <line x1="${sx(0)}" y1="${pad}" x2="${sx(0)}" y2="${H - pad}" stroke="#94a3b8" stroke-width="1.3"/>
        <text x="${W - pad + 6}" y="${sy(0) + 3}" font-size="9.5" fill="#cbd5e1">x</text>
        <text x="${sx(0) + 5}" y="${pad - 6}" font-size="9.5" fill="#cbd5e1">y</text>
        <g clip-path="url(#${clipId})">${pathsSvg}${zeroDots}${y0Dot}</g>
        <g class="graph-hover-layer" style="display:none">
          <line class="gh-vx" x1="0" y1="${pad}" x2="0" y2="${H - pad}" stroke="#22d3ee55" stroke-dasharray="3 3"/>
          <circle class="gh-dot" cx="0" cy="0" r="4.5" fill="#22d3ee" stroke="#07101e" stroke-width="2"/>
        </g>
      </svg>
    `;

    const svgEl = svgWrap.querySelector("svg");
    const hoverLayer = svgWrap.querySelector(".graph-hover-layer");
    const ghVx = svgWrap.querySelector(".gh-vx");
    const ghDot = svgWrap.querySelector(".gh-dot");

    const summaryParts = [];
    if (cleanZeros.length > 0) summaryParts.push(`🟡 Zeros: x ≈ ${cleanZeros.slice(0, 5).join(", ")}`);
    if (hasY0) summaryParts.push(`🟢 f(0) = ${Number(y0.toFixed(2))}`);
    const baseInfo = summaryParts.join(" · ") || "Passa o rato sobre o gráfico para ler coordenadas (x, f(x)).";
    infoRow.textContent = baseInfo;

    svgEl.addEventListener("mousemove", e => {
      const rect = svgEl.getBoundingClientRect();
      const px = ((e.clientX - rect.left) / rect.width) * W;
      if (px < pad || px > W - pad) { hoverLayer.style.display = "none"; infoRow.textContent = baseInfo; return; }
      const xv = invSx(px);
      const yv = compiled.fn(xv);
      if (!Number.isFinite(yv) || yv < yMin || yv > yMax) {
        hoverLayer.style.display = "none";
        infoRow.textContent = `x = ${xv.toFixed(2)} · f(x) fora da janela / indefinido`;
        return;
      }
      hoverLayer.style.display = "";
      ghVx.setAttribute("x1", px.toFixed(1));
      ghVx.setAttribute("x2", px.toFixed(1));
      ghDot.setAttribute("cx", px.toFixed(1));
      ghDot.setAttribute("cy", sy(yv).toFixed(1));
      infoRow.textContent = `📍 x = ${xv.toFixed(2)}  →  f(x) = ${yv.toFixed(2)}` + (summaryParts.length ? `  |  ${baseInfo}` : "");
    });

    svgEl.addEventListener("mouseleave", () => {
      hoverLayer.style.display = "none";
      infoRow.textContent = baseInfo;
    });
  }

  draw();
  return card;
}

function openGraphExplorer(initialExpr = "x^2 - 4") {
  setTab("aula");
  closeSidebar();
  const wrap = document.createElement("div");
  wrap.className = "msg-wrap";
  const av = document.createElement("div");
  av.className = "msg-avatar prof-mat";
  av.textContent = "📈";
  const bubble = document.createElement("div");
  bubble.className = "msg-bubble prof";
  bubble.style.maxWidth = "86%";
  const label = document.createElement("div");
  label.className = "msg-label mat";
  label.textContent = "EXPLORADOR DE GRÁFICOS";
  bubble.appendChild(label);
  bubble.appendChild(createFunctionGraphCard(initialExpr, [], true));
  wrap.append(av, bubble);
  const container = document.getElementById("messages");
  container.appendChild(wrap);
  container.scrollTop = container.scrollHeight;
}
