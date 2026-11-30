# syntax=docker/dockerfile:1

# Imagen oficial de Node.js 22 en Debian slim: el proyecto exige Node 22 y slim es más ligera que la completa.
FROM node:22-slim

# Modo producción: Express y npm omiten comportamientos de desarrollo.
ENV NODE_ENV=production

# Carpeta de trabajo dentro del contenedor.
WORKDIR /app

# Primero solo los manifiestos, para que Docker reutilice la capa de dependencias si el código cambia.
COPY package.json package-lock.json ./

# Instala exactamente lo del lock, sin dependencias de desarrollo (Playwright no entra en la imagen).
RUN npm ci --omit=dev && npm cache clean --force

# Copia solo lo necesario para ejecutar la app. .dockerignore evita que entren .env, pruebas o entregas.
COPY server.js ./
COPY public ./public

# No ejecutar como root: la imagen oficial trae el usuario sin privilegios "node".
USER node

# Documenta el puerto por defecto. Render inyecta PORT (10000) y la app lo lee de process.env.PORT.
EXPOSE 3000

# Docker marca el contenedor como sano solo si /health responde 200.
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:' + (process.env.PORT || 3000) + '/health').then(r => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"

# FALLA PROVOCADA (Día 9, paso 4): este script no existe. Quitar al terminar el diagnóstico.
RUN npm run no-existe

# Arranca el servidor; escucha en 0.0.0.0 y en process.env.PORT.
CMD ["node", "server.js"]
