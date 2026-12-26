FROM node:24-trixie-slim
RUN apt-get update \
 && apt-get install -y --no-install-recommends chromium xvfb openbox scrot xdotool x11-xserver-utils xterm bash ca-certificates curl git jq ripgrep unzip zip file procps \
      python3 python3-venv python3-pip build-essential ffmpeg imagemagick sqlite3 fd-find gh tmux bc \
      fonts-noto-core fonts-noto-color-emoji fonts-liberation \
 && rm -rf /var/lib/apt/lists/* \
 && ln -s /usr/bin/fdfind /usr/local/bin/fd \
 && groupadd --gid 61002 agent && useradd --create-home --uid 61002 --gid 61002 --shell /bin/bash agent \
 && mkdir -m 1777 /tmp/.X11-unix
COPY --from=ghcr.io/astral-sh/uv:0.14.0@sha256:63f073253f2826c7776cfd6072c08003422c4ada0ed87c7edc734ad2358f2c7f /uv /uvx /usr/local/bin/
ARG UBLOCK=2026.1223.54
ARG UBLOCK_SHA256=23786d6edc047dbb0705bfa23b1abaea564e0569baa8868599f858c35450ebb5
RUN curl -fsSL --retry 3 -o /tmp/ublock.zip "https://github.com/uBlockOrigin/uBOL-home/releases/download/$UBLOCK/uBOLite_$UBLOCK.chromium.zip" \
 && echo "$UBLOCK_SHA256  /tmp/ublock.zip" | sha256sum -c - \
 && unzip -q /tmp/ublock.zip -d /opt/ublock && chown -R agent:agent /opt/ublock && rm /tmp/ublock.zip
COPY policy.json /etc/chromium/policies/managed/meldbot.json
WORKDIR /opt/computer
COPY package.json npm-shrinkwrap.json ./
RUN npm ci --omit=dev --no-fund --no-audit && npm cache clean --force
COPY server.js screens.js desktop.js keyboard.js handoff.js challenge.js cookies.js verification.js file.js script.js check.js start.sh ./
USER agent
WORKDIR /home/agent
CMD ["bash", "/opt/computer/start.sh"]
