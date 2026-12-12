@echo off
chcp 65001 >nul
title Ilook - conferir a mensalidade de teste no Mercado Pago (so leitura)
cd /d "%~dp0apps\api"
echo Perguntando ao Mercado Pago de TESTE (so leitura, nada e ativado)...
call npm run --silent mp:conferir-assinatura > .teste-mp\conferir-assinatura.log 2>&1
type .teste-mp\conferir-assinatura.log
echo.
pause
