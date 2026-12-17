@echo off
cd /d "%~dp0"
echo ============================================
echo   ACFES M23 - Professor Rodrigo (Matematica)
echo ============================================
echo.
echo A iniciar o servidor...
echo Acede em: http://localhost:5000
echo.

if exist "C:\Users\ricar\AppData\Local\Programs\Python\Python310\python.exe" (
    "C:\Users\ricar\AppData\Local\Programs\Python\Python310\python.exe" app.py
    goto end
)

where python >nul 2>nul
if %errorlevel%==0 (
    python app.py
    goto end
)

where py >nul 2>nul
if %errorlevel%==0 (
    py -3 app.py
    goto end
)

echo [ERRO] Python nao encontrado. Instala o Python 3.10+ e corre: pip install -r requirements.txt

:end
pause
