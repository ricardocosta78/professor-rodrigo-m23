# ACFES M23 — Professor Rodrigo (Matemática)

Aplicação web de preparação para o exame **ACFES Maiores de 23 Anos — Matemática** da Universidade Aberta (UAb).  
Usa **Flask** + **Groq API** (via OpenAI SDK) + **edge-tts** (vozes neurais Microsoft) + **ReportLab** (exportação PDF).

---

## INSTALAÇÃO RÁPIDA

### 1. Pré-requisitos
- Python 3.10 ou superior
- Conta Groq com API key (https://console.groq.com)

### 2. Instalar dependências
```bash
pip install -r requirements.txt
```

### 3. Configurar o ficheiro `.env`
Cria um ficheiro `.env` na raiz do projeto com a tua chave Groq:

```env
GROQ_API_KEY=gsk_...
# Opcional: fixar modelo (por omissão: llama-3.3-70b-versatile)
# GROQ_MODEL=llama-3.3-70b-versatile
# Opcional: limite de tokens por resposta (por omissão: 3072)
# GROQ_MAX_TOKENS=3072
```

### 4. Correr a aplicação
No Windows podes executar diretamente `arrancar.bat`, ou pela linha de comandos:
```bash
python app.py
```

### 5. Abrir no browser
```
http://localhost:5000
```

---

## VOZES DISPONÍVEIS

| Chave | Voz | Género | Sotaque |
|-------|-----|--------|---------|
| `pt_masculino_duarte` | Duarte | Masculino | 🇵🇹 Português Europeu |
| `pt_feminino_raquel` | Raquel | Feminino | 🇵🇹 Português Europeu |
| `br_masculino_antonio` | António | Masculino | 🇧🇷 Português do Brasil |
| `br_feminino_francisca` | Francisca | Feminino | 🇧🇷 Português do Brasil |

As vozes Microsoft Neural (`edge-tts`) requerem ligação à internet. Podes ativar ou desativar a leitura automática no painel esquerdo.

---

## FUNCIONALIDADES

- **5 temas do programa ACFES M23**: Estatística Descritiva, Combinatória e Probabilidades, Funções (1), Sucessões e Funções (2)
- **9 aulas rápidas** + **atalhos pedagógicos** em cada resposta (*Copiar*, *Explicar mais simples* e *Outro exercício*)
- **Renderização matemática com KaTeX** + suporte a tabelas Markdown (ex.: tabelas de frequências) e limpeza automática de LaTeX no áudio e PDF
- **Escolha Múltipla interativa (Parte A)**: botões clicáveis **A–E** diretamente nas questões lançadas pelo professor
- **Modo Simulado com Temporizador de 2h00**: cronómetro persistente com pausa e avisos automáticos aos 30 min, 10 min e fim do tempo
- **Separador Formulário**: folha de fórmulas essenciais dos 5 capítulos com pesquisa instantânea e botão *Praticar*
- **Correção de resoluções (TXT, PDF e Fotos)**: extração automática de texto em PDFs e leitura de fotos de resoluções manuscritas (via visão Groq)
- **Exportação PDF**: descarrega mensagens individuais (aula, prova, correção) ou toda a sessão num único PDF (**📄 PDF Sessão**)
- **Voz neural + microfone**: 4 vozes PT-PT/PT-BR, controlo de velocidade (`0.85×`, `1×`, `1.15×`), toggle de leitura automática e ditado por microfone (Web Speech API / Groq Whisper)
- **Teclado de símbolos matemáticos** junto à caixa de texto (`²`, `³`, `√`, `π`, `≤`, `≥`, `≠`, `∞`, `ln()`, `e^x`, `C(n,k)`, `lim`, `f'(x)`)
- **Gráficos interativos de funções** diretamente no chat (e via **📈 Explorador de Gráficos**), com zoom, coordenadas ao passar o rato, zeros, `f(0)` e edição ao vivo
- **Caderno de Erros ("Rever Erros")** com captura automática de respostas erradas e revisão direcionada
- **Progresso por capítulo (A–E)**, **persistência automática da conversa** e **Exportar / Importar Backup (`.json`)**

---

## ESTRUTURA DO PROJETO

```text
M23MATEMATICA/
├── app.py                  # Servidor Flask, Groq API, TTS e geração de PDF
├── requirements.txt        # Dependências Python
├── Procfile                # Configuração de arranque em produção (Gunicorn)
├── arrancar.bat            # Script de arranque rápido no Windows
├── README.md
├── templates/
│   └── index.html          # Interface principal
└── static/
    ├── css/
    │   └── style.css       # Estilos (inclui modo responsivo)
    ├── js/
    │   └── app.js          # Lógica frontend
    └── audio/              # Ficheiros MP3 temporários (auto-limpeza > 1h)
```

---

## PROBLEMAS COMUNS

- **"GROQ_API_KEY não configurada"** → Verifica se o ficheiro `.env` existe na pasta do projeto e contém `GROQ_API_KEY=...`
- **"Erro de ligação"** → Confirma que o servidor está a correr (`python app.py` ou `arrancar.bat`)
- **Sem áudio** → `edge-tts` precisa de internet para contactar os servidores Microsoft
- **"ModuleNotFoundError"** → Executa `pip install -r requirements.txt`
