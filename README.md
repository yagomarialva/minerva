# Minerva

Biblioteca pessoal de e-books com interface inspirada no **Kindle** (Paperwhite / Modo Escuro), busca integrada no **eLivros (`elivros.info`)** e **LibGen**, extração automática de capas, CRUD completo da biblioteca, conversão para EPUB e envio direto para o seu Kindle.

---

## Funcionalidades

- **Busca Multi-Fonte**: Pesquisa simultânea em `elivros.info` e `libgen.li` com filtros por origem.
- **Downloads em Tempo Real**: Fila assíncrona com barra de progresso via WebSocket (`/ws/`).
- **Biblioteca Estilo Kindle**:
  - Visualização em **Grade** ou **Lista**, filtros por formato (`EPUB`, `PDF`) e busca local.
  - **Modo Papel** (E-Ink claro) e **Modo Escuro**.
  - **Extração automática de capas** de arquivos `.epub` (servidas localmente via `/api/cover`).
- **CRUD Completo na Biblioteca**:
  - **Adicionar** livros manualmente (`.epub`, `.pdf`, `.mobi`, `.azw3`) com capa personalizada opcional.
  - **Editar** título, autor, idioma e imagem de capa.
  - **Excluir** livro do banco e do disco.
  - **Converter** outros formatos para EPUB usando Calibre (`ebook-convert`).
- **Enviar para o Kindle**:
  - Disparo direto do livro por e-mail para o endereço `@kindle.com`.
  - Modo **Gmail (Rápido)** (configura `smtp.gmail.com:587` automaticamente) ou **SMTP Personalizado**.

---

## Pré-requisitos

- **Docker** e **Docker Compose** (recomendado para produção/homelab)
- *(Opcional, apenas para desenvolvimento local sem Docker)*: **Go 1.26+**, **Node.js 20+** e **Calibre** (`ebook-convert`)

---

## Instalação e Configuração (Docker)

### 1. Clonar o repositório

```bash
git clone https://github.com/yagomarialva/minerva.git
cd minerva
```

### 2. Configurar variáveis de ambiente (`.env`)

Crie o arquivo `.env` a partir do modelo `.env.example`:

```bash
cp .env.example .env
```

Edite o `.env` com as suas informações (este arquivo está no `.gitignore` e **não** é enviado ao Git):

```env
KINDLE_EMAIL=seunome@kindle.com
SMTP_SERVER=smtp.gmail.com
SMTP_PORT=587
SMTP_USER=seuemail@gmail.com
SMTP_PASSWORD=sua_app_password_sem_espacos
SMTP_FROM_EMAIL=seuemail@gmail.com
```

#### Como configurar o Gmail para envio ao Kindle:
1. Ative a **Verificação em duas etapas** na sua conta Google.
2. Acesse [myaccount.google.com/apppasswords](https://myaccount.google.com/apppasswords) e gere uma **Senha de App** (16 letras) para o Minerva.
3. Coloque essa senha (sem espaços) em `SMTP_PASSWORD` no `.env` (ou preencha diretamente na aba **Kindle** da interface web).
4. Na sua conta Amazon, acesse **Gerenciar seu conteúdo e dispositivos → Preferências → Configurações de documentos pessoais** e adicione o seu `SMTP_FROM_EMAIL` na lista de **E-mails de Documentos Pessoais Aprovados**.

### 3. Subir os containers

```bash
docker compose up -d --build
```

O sistema ficará disponível em:
- **Interface Web (Kindle UI):** `http://localhost:3004` (ou `http://<IP-DO-SERVIDOR>:3004`)
- **Health check da API:** `http://localhost:3004/api/health`

Os livros baixados ficam persistidos em `./books` e o banco SQLite em `./data/minerva.db`.

---

## Desenvolvimento Local e Testes

### Backend (Go)

```bash
cd backend
DB_PATH=./minerva.db BOOKS_DIR=../books go run ./cmd/server
```

Executar o teste de ponta a ponta (busca e download no `elivros.info` e `libgen.li`):

```bash
cd backend
go test -v ./...
```

### Frontend (Angular)

```bash
cd frontend
npm install
npm start
```

---

## Principais Endpoints da API

| Método | Rota | Descrição |
| --- | --- | --- |
| `GET` | `/api/health` | Verifica se o backend está ativo |
| `GET` | `/api/search?q=...` | Busca livros no eLivros e LibGen |
| `GET` | `/api/library` | Lista livros disponíveis na biblioteca |
| `POST` | `/api/books` | Upload manual de livro (multipart/form-data) |
| `PUT` | `/api/books?id=...` | Atualiza metadados e/ou capa do livro |
| `DELETE` | `/api/books?id=...` | Remove o livro do banco e do disco |
| `GET` | `/api/cover?id=...` | Retorna a capa extraída/salva do livro |
| `POST` | `/api/download` | Enfileira livro encontrado na busca |
| `GET` | `/api/queue` | Lista downloads na fila/em andamento/com erro |
| `GET` | `/api/download-file?id=...` | Faz download do arquivo para o computador |
| `POST` | `/api/convert?id=...` | Converte o livro para EPUB via Calibre |
| `POST` | `/api/send-kindle?id=...` | Envia o livro para o e-mail do Kindle |
| `GET` / `POST` | `/api/settings` | Lê ou salva configurações do Kindle e SMTP |
