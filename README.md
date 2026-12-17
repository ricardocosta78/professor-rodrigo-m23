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
- **9 aulas rápidas**: conceito + exemplo resolvido passo a passo + exercício prático
- **Gerar Prova-Modelo**: prova completa de 20 valores (Parte A escolha múltipla + Parte B desenvolvimento), sem calculadora
- **Correção de resoluções**: upload de `.txt` lido automaticamente ou colagem direta na caixa de texto, com notas por passo e total em 20 valores
- **Exportação PDF**: descarrega aulas, provas e correções formatadas em PDF
- **Voz neural + controlo de áudio**: 4 vozes PT-PT/PT-BR, reutilização de áudio em cache e toggle de leitura automática
- **Progresso**: histórico de notas guardado no `localStorage` do browser com gráfico de evolução
- **Separador Programa**: todos os subtemas clicáveis para iniciar aulas imediatamente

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
