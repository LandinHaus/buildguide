FROM mcr.microsoft.com/playwright:v1.66.1-noble@sha256:6e51ecafc37cbc4a35e851b5610767561f89e7f0de7d2e91032b74a24f854199

# the version packageManager in package.json names (scripts/text-check.mjs keeps them equal). Its install script runs:
# it puts the native binary where `devcontainer exec` can start pnpm. npm 12 blocks it unless named.
RUN npm install --global --allow-scripts=pnpm pnpm@12.30.1

USER ubuntu
