FROM node:22-slim
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev
COPY *.js ./
COPY assets ./assets
COPY vendor ./vendor
COPY scripts ./scripts
COPY supabase ./supabase
ENV HOST=0.0.0.0
ENV PORT=3000
ENV LDR_STORE=supabase
EXPOSE 3000
CMD ["npm", "start"]
