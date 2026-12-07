#!/usr/bin/env bash
# نشر تطبيق عين التحكم على خادم Ubuntu/Debian.
# الاستخدام (كـ root):  bash vps.sh [النطاق]
# بدون نطاق يُستخدم <IP>.sslip.io ليحصل الموقع على HTTPS، لأن المتصفح لا يفتح الكاميرا بدون HTTPS.
set -euo pipefail
# إن شُغِّل السكربت من داخل نسخة المشروع (ملف مضغوط) نستخدمها، وإلا ننزّلها من GitHub
SRC=$(cd "$(dirname "$0")/.." && pwd)
APP_DIR=/opt/eye-controlled
[ -f "$SRC/package.json" ] && APP_DIR=$SRC
PORT=3080
IP=$(curl -4 -s https://api.ipify.org)
DOMAIN=${1:-${IP//./-}.sslip.io}

apt-get update -qq
apt-get install -y -qq git curl ca-certificates debian-keyring debian-archive-keyring apt-transport-https gnupg >/dev/null

if ! command -v node >/dev/null || [ "$(node -v | cut -d. -f1 | tr -d v)" -lt 20 ]; then
  curl -fsSL https://deb.nodesource.com/setup_22.x | bash - >/dev/null
  apt-get install -y -qq nodejs >/dev/null
fi

if [ -d "$APP_DIR/.git" ]; then git -C "$APP_DIR" pull -q
elif [ ! -f "$APP_DIR/package.json" ]; then git clone -q https://github.com/nabaa-dev/eye-controlled "$APP_DIR"; fi
cd "$APP_DIR"
npm ci --omit=dev --silent
mkdir -p models
[ -s models/face_landmarker.task ] || curl -fsSL -o models/face_landmarker.task \
  https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task
id eyeapp >/dev/null 2>&1 || useradd --system --no-create-home eyeapp

cat > /etc/systemd/system/eye-controlled.service <<UNIT
[Unit]
Description=Eye-Controlled web app
After=network.target
[Service]
WorkingDirectory=$APP_DIR
ExecStart=$(command -v node) server.js
Environment=PORT=$PORT NODE_ENV=production
User=eyeapp
Restart=always
[Install]
WantedBy=multi-user.target
UNIT
systemctl daemon-reload
systemctl enable --now eye-controlled
systemctl restart eye-controlled

# HTTPS: Caddy إن لم يكن هناك خادم ويب آخر على 80/443، وإلا نترك الربط لك
if command -v caddy >/dev/null || ! ss -ltn '( sport = :80 or sport = :443 )' | grep -q LISTEN; then
  FRESH=0
  if ! command -v caddy >/dev/null; then
    FRESH=1
    curl -1sLf https://dl.cloudsmith.io/public/caddy/stable/gpg.key | gpg --dearmor --yes -o /usr/share/keyrings/caddy-stable-archive-keyring.gpg
    curl -1sLf https://dl.cloudsmith.io/public/caddy/stable/debian.deb.txt > /etc/apt/sources.list.d/caddy-stable.list
    apt-get update -qq && apt-get install -y -qq caddy >/dev/null
  fi
  mkdir -p /etc/caddy/sites
  echo "$DOMAIN {
  reverse_proxy 127.0.0.1:$PORT
}" > /etc/caddy/sites/eye-controlled.caddy
  grep -q 'import sites/\*' /etc/caddy/Caddyfile 2>/dev/null || {
    [ "$FRESH" = 1 ] && : > /etc/caddy/Caddyfile   # إزالة صفحة Caddy الافتراضية فقط إن ثبّتناه الآن
    echo 'import sites/*' >> /etc/caddy/Caddyfile
  }
  command -v ufw >/dev/null && ufw status | grep -q active && ufw allow 80,443/tcp >/dev/null
  systemctl reload caddy || systemctl restart caddy
  sleep 8
  echo; echo "تم النشر: https://$DOMAIN"
  echo "دليل الاستخدام: https://$DOMAIN/about.html"
else
  echo; echo "التطبيق يعمل على http://127.0.0.1:$PORT"
  echo "المنفذان 80/443 مستخدمان من خادم ويب آخر (nginx؟). أضف reverse proxy إلى 127.0.0.1:$PORT مع HTTPS."
fi
curl -s -o /dev/null -w "فحص داخلي: %{http_code}\n" http://127.0.0.1:$PORT/health
