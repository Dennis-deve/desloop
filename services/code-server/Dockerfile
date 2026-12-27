# Code-Server: a full VS Code with a terminal in the browser, for the Creators and Engineers courses.
# Run it for ONE class or school at a time and never put desloop secrets in this service (see README.md).
FROM codercom/code-server:4.96.4
USER root
RUN apt-get update \
 && apt-get install -y --no-install-recommends python3 python3-pip python3-venv git nodejs npm \
 && rm -rf /var/lib/apt/lists/*
USER coder
RUN mkdir -p /home/coder/workspace /home/coder/.local/share/code-server/User
COPY --chown=coder:coder settings.json /home/coder/.local/share/code-server/User/settings.json
ENV PORT=8080
EXPOSE 8080
# The sign-in password comes from the PASSWORD environment variable. Without it code-server makes one up and prints it to the log.
CMD ["sh", "-c", "exec code-server --bind-addr 0.0.0.0:${PORT} --auth password --disable-telemetry --disable-update-check --disable-getting-started-override /home/coder/workspace"]
