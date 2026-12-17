FROM node:24-alpine
WORKDIR /app
COPY --chown=node:node bin/ ./bin/
RUN mkdir /data && chown node:node /data
USER node
ENV LEAGUE_HOST=0.0.0.0 LEAGUE_DATA=/data
EXPOSE 5210
CMD ["node","bin/league.cjs","serve"]
