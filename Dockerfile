# Managed transcription relay (relay/). Lives at the repository root so Railway picks it up and so relay/ can import the
# prompt builders in app/. The desktop app and the site do not use it.
# pinned by digest so a rebuilt image is the same image; Dependabot proposes digest updates (.github/dependabot.yml)
FROM node:25-alpine@sha256:bdf2cca6fe3dabd014ea60163eca3f0f7015fbd5c7ee1b0e9ccb4ced6eb02ef4
WORKDIR /srv
COPY relay/package.json relay/package-lock.json relay/
# no install scripts run: none of the relay's dependencies needs one, and CI installs the same way
RUN cd relay && npm ci --omit=dev --ignore-scripts
COPY relay/ relay/
COPY app/*.js app/
COPY app/speech/ app/speech/
# the KB sync worker (relay/kbSync/run.js) plans notes with app/ee/kbUpstream.js; these are it and the modules it
# imports outside app/*.js. relay/scripts/check-image.mjs builds this same tree and fails when an import is missing
COPY app/ee/kbUpstream.js app/ee/sync.js app/ee/
COPY app/ee/store/remote.js app/ee/store/
COPY app/store/local.js app/store/
COPY app/cli/devGuard.mjs app/cli/
# the shared engines import ws from their own directory; the relay's install serves them
RUN ln -s /srv/relay/node_modules /srv/app/node_modules
WORKDIR /srv/relay
ENV NODE_ENV=production
# the relay writes nothing to disk, so it runs as the image's unprivileged node user
USER node
CMD ["node", "server.js"]
