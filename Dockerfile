FROM node:20-alpine

ENV NODE_ENV=production
WORKDIR /app

# Solo dependencias de producción
COPY package*.json ./
RUN npm ci --omit=dev --no-audit --no-fund

# Código de la aplicación
COPY . .

# Datos persistentes fuera de la imagen
VOLUME ["/app/data"]

EXPOSE 3000
USER node

CMD ["node", "server.js"]
