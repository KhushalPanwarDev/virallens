FROM node:24-bookworm-slim
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY . .
RUN npm run build
ENV HOST=0.0.0.0 NODE_ENV=production
EXPOSE 3000
CMD ["npm","run","start"]
