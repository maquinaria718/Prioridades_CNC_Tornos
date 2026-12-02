@echo off
title Bot WhatsApp - Trabajos Tornos
cd /d "%~dp0"
where node >nul 2>nul || (echo Falta instalar Node.js: https://nodejs.org  ^(version LTS^) & pause & exit /b)
if not exist node_modules (echo Instalando por primera vez, espera... & call npm install)
:otra
node bot.js
echo El bot se detuvo. Se reinicia en 10 segundos...
timeout /t 10 >nul
goto otra
