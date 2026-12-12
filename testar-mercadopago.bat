@echo off
chcp 65001 >nul
title Ilook - teste do Mercado Pago
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0testar-mercadopago.ps1"
