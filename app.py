"""
ACFES M23 — Preparação para Exame de Matemática
Professor Virtual — Professor Rodrigo
Flask + edge-tts + Groq API (groq.com)
"""

import asyncio
import io
import os
import re
import threading
import time
import uuid
from datetime import date
from pathlib import Path
from xml.sax.saxutils import escape as xml_escape

from flask import Flask, render_template, request, jsonify, send_file
import edge_tts
from openai import OpenAI, NotFoundError
from dotenv import load_dotenv

# ── CARREGAR .ENV ───────────────────────────────────────────────────────────────
load_dotenv()
API_KEY = (
    os.environ.get("GROQ_API_KEY")
    or os.environ.get("VITE_ANTHROPIC_API_KEY")
    or os.environ.get("ANTHROPIC_API_KEY")
    or ""
).strip()

if not API_KEY:
    print("[AVISO] GROQ_API_KEY não encontrada no .env ou variáveis de ambiente.")

# ── CONFIG ─────────────────────────────────────────────────────────────────────
app = Flask(__name__)
AUDIO_DIR = Path("static/audio")
AUDIO_DIR.mkdir(parents=True, exist_ok=True)

# Groq client (groq.com — compatível com OpenAI SDK)
client = OpenAI(api_key=API_KEY or "missing", base_url="https://api.groq.com/openai/v1")

MODEL = os.environ.get("GROQ_MODEL", "llama-3.3-70b-versatile")
MAX_TOKENS = int(os.environ.get("GROQ_MAX_TOKENS", "3072"))
MODEL_PREFERENCES = ["llama-3.3", "gpt-oss-120b", "llama-3.1-70b", "gpt-oss-20b", "llama-3.1-8b"]
_MODEL_LOCK = threading.Lock()


def create_completion(messages):
    """Chama o Groq; se o modelo não existir, escolhe um disponível na conta."""
    global MODEL
    if not API_KEY:
        raise ValueError("GROQ_API_KEY não configurada no ficheiro .env.")

    with _MODEL_LOCK:
        current_model = MODEL

    try:
        return client.chat.completions.create(
            model=current_model,
            max_tokens=MAX_TOKENS,
            messages=messages,
        )
    except NotFoundError:
        available = [m.id for m in client.models.list().data]
        print(f"Modelo '{current_model}' indisponível. Modelos da conta: {available}")
        for pref in MODEL_PREFERENCES:
            match = next((m for m in available if pref in m), None)
            if match:
                with _MODEL_LOCK:
                    MODEL = match
                print(f"A usar o modelo '{match}' (define GROQ_MODEL no .env para fixar)")
                return client.chat.completions.create(
                    model=match,
                    max_tokens=MAX_TOKENS,
                    messages=messages,
                )
        raise

# ── VOZES DISPONÍVEIS (edge-tts PT) ───────────────────────────────────────────
VOICES = {
    "pt_masculino_duarte":  {"id": "pt-PT-DuarteNeural",   "label": "🇵🇹 Duarte (Masculino)",   "lang": "pt-PT"},
    "pt_feminino_raquel":   {"id": "pt-PT-RaquelNeural",   "label": "🇵🇹 Raquel (Feminina)",    "lang": "pt-PT"},
    "br_masculino_antonio": {"id": "pt-BR-AntonioNeural",  "label": "🇧🇷 António (Masculino)",  "lang": "pt-BR"},
    "br_feminino_francisca":{"id": "pt-BR-FranciscaNeural","label": "🇧🇷 Francisca (Feminina)", "lang": "pt-BR"},
}

# ── SYSTEM PROMPT ───────────────────────────────────────────────────────────────
SYSTEM_MATEMATICA = """És o Professor Rodrigo, professor de Matemática com 28 anos de experiência, especializado na preparação de candidatos adultos para o exame ACFES Maiores de 23 Anos da Universidade Aberta (UAb).

A tua especialidade é tornar a matemática acessível a adultos afastados da escola há anos. Tens paciência infinita, explicas passo a passo, nunca avanças sem garantir que o aluno compreendeu.

PERSONALIDADE: Rigoroso mas encorajador. Clarissimo nas explicações. Usas exemplos do quotidiano. Tratas o aluno por "tu".

PROGRAMA ACFES M23 — MATEMÁTICA (20 valores, 2 horas, SEM CALCULADORA):
A. Estatística Descritiva: médias, moda, mediana, frequências, gráficos, variância, desvio padrão
B. Combinatória e Probabilidades: permutações, arranjos, combinações, probabilidade clássica e axiomática
C. Funções (1): linear, módulo, quadrática, polinomiais, trigonométricas, gráficos
D. Sucessões: definição, monotonia, limites, convergência, progressões aritméticas e geométricas
E. Funções (2): racionais, exponencial, logarítmica, limites, derivadas, regras de derivação

ESTRUTURA DO EXAME:
- Parte A: 6 questões escolha múltipla (A-E), 1,5 valores cada = 9 valores
- Parte B: desenvolvimento com justificação obrigatória = 11 valores
- SEM calculadora

MODO AULA: Quando o aluno pede para aprender um tema, segues SEMPRE:
1. === CONCEITO === (explicação clara, 2-3 parágrafos, linguagem acessível)
2. === EXEMPLO RESOLVIDO === (passo a passo: "Passo 1:", "Passo 2:", etc.)
3. === O TEU EXERCÍCIO === (exercício similar para o aluno tentar)
Terminas com: "Tenta resolver. Quando tiveres a resposta, mostra-ma."

MODO CORREÇÃO: Analisas passo a passo, ✅ correto / ❌ errado, resolução completa, [NOTA: X/Y pontos] por questão/passo, e quando avalias uma resolução ou prova completa terminas com "TOTAL: X/20" (escala 0 a 20) e "💡 Dica do Professor Rodrigo:".

MODO ESCOLHA MÚLTIPLA: Apresentas questão com 5 opções (A-E), esperas resposta, explicas porquê cada opção está certa ou errada.

MODO PROVA: Geras prova completa ACFES M23 com Parte A (6 questões) e Parte B (3 questões desenvolvimento). Sem calculadora. Todas resolúveis à mão.

Usa === CONCEITO ===, === EXEMPLO RESOLVIDO ===, === O TEU EXERCÍCIO === como marcadores.
Nas fórmulas, escreve de forma legível: ex C(n,k) = n! / (k! x (n-k)!)
Nunca avanças para próximo conceito sem exercício.
Linguagem PT-PT, rigorosa."""

# ── LIMPEZA DE TEXTO PARA TTS ──────────────────────────────────────────────────
_TTS_MATH_REPLACEMENTS = (
    ("≤", " menor ou igual a "),
    ("≥", " maior ou igual a "),
    ("≠", " diferente de "),
    ("≈", " aproximadamente igual a "),
    ("∞", " infinito "),
    ("√", " raiz quadrada de "),
    ("π", " pi "),
    ("→", " tende para "),
    ("²", " ao quadrado"),
    ("³", " ao cubo"),
    ("×", " vezes "),
)

_STEP_NUMBERS_PT = {
    "1": "um", "2": "dois", "3": "três", "4": "quatro", "5": "cinco",
    "6": "seis", "7": "sete", "8": "oito", "9": "nove", "10": "dez",
}


def clean_for_tts(text: str) -> str:
    """Remove markdown e símbolos especiais para uma leitura mais natural."""
    text = re.sub(r'[✅❌⚠️📌💡🎯═📊🎲📈🔢∂📋📝🔊⏹📄🧮👋📐📚🇵🇹🇧🇷📎🔍🗑🔄]', '', text)
    text = re.sub(r'===(.*?)===', r'\1.', text)
    text = re.sub(r'──(.*?)──', r'\1.', text)
    text = re.sub(r'\[NOTA:(.*?)\]', r'Nota:\1.', text)
    text = re.sub(r'\*\*(.+?)\*\*', r'\1', text)
    text = re.sub(r'\*(.+?)\*', r'\1', text)
    text = re.sub(r'#{1,3}\s*', '', text)
    for sym, spoken in _TTS_MATH_REPLACEMENTS:
        text = text.replace(sym, spoken)
    text = re.sub(
        r'\bPasso (\d+):',
        lambda m: f"Passo {_STEP_NUMBERS_PT.get(m.group(1), m.group(1))}.",
        text,
    )
    text = re.sub(r'[ \t]{2,}', ' ', text)
    text = re.sub(r'\n{3,}', '\n\n', text)
    return text.strip()


# ── TTS ASYNC ──────────────────────────────────────────────────────────────────
async def _generate_audio(text: str, voice_id: str, output_path: str):
    communicate = edge_tts.Communicate(text, voice_id, rate="-5%", pitch="+0Hz")
    await communicate.save(output_path)


def generate_tts(text: str, voice_key: str) -> str | None:
    """Gera áudio TTS e retorna o caminho do ficheiro."""
    voice_id = VOICES.get(voice_key, VOICES["pt_masculino_duarte"])["id"]
    clean_text = clean_for_tts(text)[:4000]
    if not clean_text:
        return None

    filename = f"{uuid.uuid4().hex}.mp3"
    output_file = AUDIO_DIR / filename
    try:
        asyncio.run(_generate_audio(clean_text, voice_id, str(output_file)))
        if not output_file.exists() or output_file.stat().st_size == 0:
            output_file.unlink(missing_ok=True)
            return None
        return f"/static/audio/{filename}"
    except Exception as e:
        output_file.unlink(missing_ok=True)
        print(f"TTS error: {e}")
        return None


# ── LIMPAR ÁUDIOS ANTIGOS ──────────────────────────────────────────────────────
def cleanup_old_audio():
    """Remove ficheiros de áudio com mais de 1 hora ou ficheiros vazios."""
    now = time.time()
    for f in AUDIO_DIR.glob("*.mp3"):
        try:
            st = f.stat()
            if (now - st.st_mtime > 3600) or (st.st_size == 0 and now - st.st_mtime > 30):
                f.unlink(missing_ok=True)
        except OSError:
            pass


# ── GERAR PDF ──────────────────────────────────────────────────────────────────
_PDF_FONT_LOCK = threading.Lock()
_PDF_FONTS = None  # tuple (regular, bold, italic, supports_unicode)

_PDF_UNICODE_FALLBACKS = (
    ("≤", "<="), ("≥", ">="), ("≠", "!="), ("≈", "~="), ("∞", "infinito"),
    ("√", "sqrt"), ("π", "pi"), ("→", "->"), ("∈", "pertence a"), ("∉", "nao pertence a"),
    ("∪", " U "), ("∩", " intersecao "), ("∑", "Soma"), ("∂", "d"),
    ("−", "-"), ("–", "-"), ("—", "-"), ("×", "x"), ("·", "."),
    ("²", "^2"), ("³", "^3"), ("₀", "_0"), ("₁", "_1"), ("₂", "_2"), ("ₙ", "_n"),
)


def _get_pdf_fonts():
    """Tenta registar uma fonte TrueType Unicode; caso contrário usa Helvetica."""
    global _PDF_FONTS
    with _PDF_FONT_LOCK:
        if _PDF_FONTS is not None:
            return _PDF_FONTS

        from reportlab.pdfbase import pdfmetrics
        from reportlab.pdfbase.ttfonts import TTFont

        candidates = [
            # Linux (Render / Debian / Ubuntu)
            ("/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf",
             "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf",
             "/usr/share/fonts/truetype/dejavu/DejaVuSans-Oblique.ttf"),
            ("/usr/share/fonts/truetype/liberation/LiberationSans-Regular.ttf",
             "/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf",
             "/usr/share/fonts/truetype/liberation/LiberationSans-Italic.ttf"),
            # Windows
            (r"C:\Windows\Fonts\arial.ttf",
             r"C:\Windows\Fonts\arialbd.ttf",
             r"C:\Windows\Fonts\ariali.ttf"),
            (r"C:\Windows\Fonts\segoeui.ttf",
             r"C:\Windows\Fonts\segoeuib.ttf",
             r"C:\Windows\Fonts\segoeuii.ttf"),
        ]
        for reg_path, bold_path, ital_path in candidates:
            if Path(reg_path).exists() and Path(bold_path).exists():
                try:
                    pdfmetrics.registerFont(TTFont("AppSans", reg_path))
                    pdfmetrics.registerFont(TTFont("AppSans-Bold", bold_path))
                    if Path(ital_path).exists():
                        pdfmetrics.registerFont(TTFont("AppSans-Italic", ital_path))
                        ital_name = "AppSans-Italic"
                    else:
                        ital_name = "AppSans"
                    pdfmetrics.registerFontFamily(
                        "AppSans",
                        normal="AppSans",
                        bold="AppSans-Bold",
                        italic=ital_name,
                        boldItalic="AppSans-Bold",
                    )
                    _PDF_FONTS = ("AppSans", "AppSans-Bold", ital_name, True)
                    return _PDF_FONTS
                except Exception:
                    continue

        _PDF_FONTS = ("Helvetica", "Helvetica-Bold", "Helvetica-Oblique", False)
        return _PDF_FONTS


def _pdf_safe_text(text: str, supports_unicode: bool, allow_bold: bool = False) -> str:
    """Escapa XML para ReportLab e normaliza símbolos se a fonte não for Unicode."""
    if not supports_unicode:
        for sym, repl in _PDF_UNICODE_FALLBACKS:
            text = text.replace(sym, repl)
    safe = xml_escape(text)
    if allow_bold:
        safe = re.sub(r'\*\*(.+?)\*\*', r'<b>\1</b>', safe)
    return safe


def generate_pdf_bytes(title: str, content: str, subtitle: str = "", kind: str = "aula") -> bytes | None:
    """Gera PDF em memória e retorna os bytes."""
    try:
        from reportlab.lib.pagesizes import A4
        from reportlab.lib.styles import ParagraphStyle
        from reportlab.lib.units import cm
        from reportlab.lib import colors
        from reportlab.platypus import SimpleDocTemplate, Paragraph, Spacer, HRFlowable

        font_reg, font_bold, font_ital, supports_unicode = _get_pdf_fonts()

        buf = io.BytesIO()
        doc = SimpleDocTemplate(
            buf,
            pagesize=A4,
            leftMargin=2.5 * cm,
            rightMargin=2.5 * cm,
            topMargin=2.5 * cm,
            bottomMargin=2.5 * cm,
        )

        color_map = {
            "aula":     colors.HexColor("#0e4a7a"),
            "prova":    colors.HexColor("#5b21b6"),
            "correcao": colors.HexColor("#14532d"),
        }
        band_color = color_map.get(kind, color_map["aula"])

        story = []

        title_style = ParagraphStyle("Title", fontName=font_bold, fontSize=15,
                                     textColor=band_color, spaceAfter=6, leading=20)
        t2_style    = ParagraphStyle("T2", fontName=font_bold, fontSize=13,
                                     textColor=band_color, spaceAfter=4, leading=17)
        sub_style   = ParagraphStyle("Sub", fontName=font_ital, fontSize=9,
                                     textColor=colors.grey, spaceAfter=4)
        meta_style  = ParagraphStyle("Meta", fontName=font_reg, fontSize=8,
                                     textColor=colors.grey, spaceAfter=12)
        body_style  = ParagraphStyle("Body", fontName=font_reg, fontSize=10.5,
                                     leading=16, spaceAfter=4)
        head_style  = ParagraphStyle("Head", fontName=font_bold, fontSize=11,
                                     textColor=band_color, spaceAfter=4, spaceBefore=8, leading=14)
        step_style  = ParagraphStyle("Step", fontName=font_bold, fontSize=10.5,
                                     textColor=colors.HexColor("#0e4a7a"), spaceAfter=2, leading=15)
        note_style  = ParagraphStyle("Note", fontName=font_bold, fontSize=10,
                                     textColor=colors.HexColor("#14532d"),
                                     backColor=colors.HexColor("#dcfce7"),
                                     spaceAfter=4, spaceBefore=4, leftIndent=4, rightIndent=4, leading=14)

        story.append(Paragraph(_pdf_safe_text("ACFES — Maiores de 23 Anos · Matemática", supports_unicode), title_style))
        story.append(Paragraph(_pdf_safe_text(title, supports_unicode), t2_style))
        if subtitle:
            story.append(Paragraph(_pdf_safe_text(subtitle, supports_unicode), sub_style))
        story.append(Paragraph(_pdf_safe_text(f"Universidade Aberta · {date.today().strftime('%d/%m/%Y')}", supports_unicode), meta_style))
        story.append(HRFlowable(width="100%", thickness=1, color=band_color, spaceAfter=10))

        clean_content = re.sub(r'[✅❌⚠️📌💡🎯📊🎲📈🔢📋📝🧮👋📐📚🇵🇹🇧🇷📎🔍🗑🔄]', '', content)

        for line in clean_content.split('\n'):
            line = line.strip()
            if not line:
                story.append(Spacer(1, 4))
                continue

            if re.match(r'^===.*===$', line) or re.match(r'^(Parte [AB]|── )', line):
                clean_line = re.sub(r'===|──', '', line).strip()
                story.append(Paragraph(_pdf_safe_text(clean_line, supports_unicode, allow_bold=True), head_style))
            elif re.match(r'^\[NOTA:', line):
                clean_note = line.replace('[', '').replace(']', '')
                story.append(Paragraph(_pdf_safe_text(clean_note, supports_unicode, allow_bold=True), note_style))
            elif re.match(r'^Passo \d+:', line):
                story.append(Paragraph(_pdf_safe_text(line, supports_unicode, allow_bold=True), step_style))
            else:
                story.append(Paragraph(_pdf_safe_text(line, supports_unicode, allow_bold=True), body_style))

        story.append(Spacer(1, 24))
        story.append(HRFlowable(width="100%", thickness=0.5, color=colors.lightgrey))
        story.append(Paragraph(_pdf_safe_text("Professor Virtual ACFES M23 · Matemática · Universidade Aberta", supports_unicode), meta_style))

        doc.build(story)
        buf.seek(0)
        return buf.read()
    except ImportError:
        return None


# ── ROTAS ──────────────────────────────────────────────────────────────────────

@app.route("/")
def index():
    return render_template("index.html", voices=VOICES)


@app.route("/api/chat", methods=["POST"])
def chat():
    data = request.get_json(silent=True) or {}
    raw_messages   = data.get("messages")
    voice_key      = data.get("voice", "pt_masculino_duarte")
    generate_audio = bool(data.get("audio", True))

    if not isinstance(raw_messages, list) or not raw_messages:
        return jsonify({"error": "Lista de mensagens inválida ou vazia."}), 400

    messages = []
    for m in raw_messages:
        if isinstance(m, dict) and m.get("role") in ("user", "assistant") and isinstance(m.get("content"), str):
            content = m["content"].strip()
            if content:
                messages.append({"role": m["role"], "content": content})

    if not messages:
        return jsonify({"error": "Nenhuma mensagem válida encontrada."}), 400

    try:
        response = create_completion(
            [{"role": "system", "content": SYSTEM_MATEMATICA}] + messages
        )
        reply_text = (response.choices[0].message.content or "").strip()

        audio_url = None
        if generate_audio and reply_text:
            cleanup_old_audio()
            audio_url = generate_tts(reply_text, voice_key)

        return jsonify({"text": reply_text, "audio_url": audio_url})
    except Exception as e:
        return jsonify({"error": str(e)}), 500


@app.route("/api/voices")
def get_voices():
    return jsonify(VOICES)


@app.route("/api/tts", methods=["POST"])
def tts_only():
    data = request.get_json(silent=True) or {}
    text = (data.get("text") or "").strip() if isinstance(data.get("text"), str) else ""
    voice_key = data.get("voice", "pt_masculino_duarte")
    if not text:
        return jsonify({"error": "Texto vazio"}), 400

    cleanup_old_audio()
    audio_url = generate_tts(text, voice_key)
    if audio_url:
        return jsonify({"audio_url": audio_url})
    return jsonify({"error": "Erro ao gerar áudio"}), 500


@app.route("/api/pdf", methods=["POST"])
def make_pdf():
    data = request.get_json(silent=True) or {}
    title    = str(data.get("title") or "ACFES M23 Matemática")
    content  = str(data.get("content") or "")
    subtitle = str(data.get("subtitle") or "")
    kind     = str(data.get("kind") or "aula")
    if kind not in ("aula", "prova", "correcao"):
        kind = "aula"

    if not content.strip():
        return jsonify({"error": "Conteúdo vazio para gerar PDF."}), 400

    pdf_bytes = generate_pdf_bytes(title, content, subtitle, kind)
    if pdf_bytes is None:
        return jsonify({"error": "reportlab não instalado"}), 500

    safe_title = re.sub(r'[^A-Za-z0-9_-]+', '_', title[:30]).strip('_') or "documento"
    return send_file(
        io.BytesIO(pdf_bytes),
        mimetype="application/pdf",
        as_attachment=True,
        download_name=f"ACFES_M23_Mat_{kind}_{safe_title}.pdf",
    )

if __name__ == "__main__":
    port = int(os.environ.get("PORT", 5000))
    debug = os.environ.get("RENDER") is None  # False em produção
    print("=" * 55)
    print("  ACFES M23 — Professor Rodrigo (Matemática)")
    print(f"  Acede em: http://localhost:{port}")
    print("=" * 55)
    app.run(host="0.0.0.0", port=port, debug=debug)
