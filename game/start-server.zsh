#!/bin/zsh
# Запуск из любой рабочей папки. Ввод ключа скрыт.
# Для планшета по Wi-Fi: LAN=1 ./start-server.zsh
cd "${0:A:h}" || exit 1
PORT=${PORT:-8081}
if lsof -nP -iTCP:$PORT -sTCP:LISTEN >/dev/null 2>&1; then
  print "Порт $PORT уже занят. Остановите предыдущий сервер перед запуском."
  exit 1
fi
if [[ -z "$OPENAI_API_KEY" ]]; then
  read -rs 'OPENAI_API_KEY?Ключ прокси (ввод скрыт): '
  print
  export OPENAI_API_KEY
fi
if [[ -z "$OPENAI_API_KEY" ]]; then
  print 'Ключ не введён. Запуск отменён.'
  exit 1
fi
exec node server.js
