@echo off
chcp 65001 >nul
title Ilook - teste da mensalidade recorrente (Mercado Pago de teste)
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0testar-mercadopago.ps1" -Modo assinatura
