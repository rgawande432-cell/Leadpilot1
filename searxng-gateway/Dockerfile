FROM searxng/searxng:latest

USER root
COPY --chown=977:977 settings.yml /etc/searxng/settings.yml
COPY --chown=977:977 auth_app.py /usr/local/searxng/auth_app.py
COPY --chown=977:977 rate_limit.py /usr/local/searxng/rate_limit.py
COPY start.sh /usr/local/bin/urbanleads-start
RUN chmod 0755 /usr/local/bin/urbanleads-start

WORKDIR /usr/local/searxng
USER 977:977
ENTRYPOINT ["/usr/local/bin/urbanleads-start"]
