@echo off
chcp 65001 >nul
cd /d "%~dp0"
echo.
echo   Registro de horas - servidor local
echo   ----------------------------------
echo.

if exist "C:\Program Files\nodejs\node.exe" (
  set "NODE=C:\Program Files\nodejs\node.exe"
) else (
  where node >nul 2>nul
  if errorlevel 1 (
    echo   ERROR: No se ha encontrado Node.js.
    echo   Instala Node.js LTS desde https://nodejs.org/
    echo.
    pause
    exit /b 1
  )
  set "NODE=node"
)

echo   Abre en el navegador: http://127.0.0.1:3000
echo   Para detener el servidor: cierra esta ventana o pulsa Ctrl+C
echo.

"%NODE%" server.js
if errorlevel 1 (
  echo.
  echo   El servidor se ha detenido con error.
  pause
)
