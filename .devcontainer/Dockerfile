FROM mcr.microsoft.com/devcontainers/python:3.12-bookworm

# Node for the frontend
RUN curl -fsSL https://deb.nodesource.com/setup_22.x | bash - \
    && apt-get install -y --no-install-recommends nodejs postgresql-client \
    && rm -rf /var/lib/apt/lists/*

# uv for fast Python dependency management
RUN pip install --no-cache-dir uv

USER vscode
WORKDIR /workspace
