#!/bin/sh
REPO="Tanay-Rao/static-page-tester"

while ! ping -c 1 1.1.1.1 >/dev/null 2>&1; do
  sleep 5
done

wget -qO /tmp/index.html.new "https://raw.githubusercontent.com/${REPO}/main/index.html" && \
  [ -s /tmp/index.html.new ] && mv /tmp/index.html.new /www/page/index.html

wget -qO /tmp/cloudflared "https://github.com/${REPO}/releases/latest/download/cloudflared-mips"
chmod +x /tmp/cloudflared

killall cloudflared 2>/dev/null
if [ -s /etc/cf_token ]; then
  TOKEN=$(cat /etc/cf_token)
  /tmp/cloudflared tunnel --no-autoupdate run --token "$TOKEN" > /tmp/cf.log 2>&1 &
fi
