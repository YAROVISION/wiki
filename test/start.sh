#!/bin/bash
# Запуск інтерактивного тренажера тестування НАДС
open index.html || python3 -m http.server 8000
