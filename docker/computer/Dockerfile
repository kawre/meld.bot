FROM node:24-trixie-slim
RUN apt-get update \
 && apt-get install -y --no-install-recommends chromium xvfb openbox scrot xdotool x11-xserver-utils xterm bash ca-certificates curl git jq ripgrep unzip zip file procps \
      python3 python3-venv python3-pip fonts-noto-core fonts-noto-color-emoji fonts-liberation \
 && rm -rf /var/lib/apt/lists/* \
 && groupadd --gid 61002 agent && useradd --create-home --uid 61002 --gid 61002 --shell /bin/bash agent \
 && mkdir -m 1777 /tmp/.X11-unix
WORKDIR /opt/computer
COPY package.json npm-shrinkwrap.json ./
RUN npm ci --omit=dev --no-fund --no-audit && npm cache clean --force
COPY server.js screens.js desktop.js keyboard.js handoff.js challenge.js verification.js file.js script.js check.js power.js tools.js start.sh ./
RUN node tools.js tools.json
USER agent
WORKDIR /home/agent
CMD ["bash", "/opt/computer/start.sh"]
