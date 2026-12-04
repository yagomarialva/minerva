import { Routes, ActivatedRoute, RouterLink } from '@angular/router';
import { Component, OnInit, ChangeDetectorRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { MinervaService } from './services/minerva.service';

const KINDLE_SHARED_STYLES = `
  .page-header {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    margin-bottom: 20px;
    padding-bottom: 12px;
    border-bottom: 1px solid var(--border-ink);
  }
  .page-title-group {
    display: flex;
    align-items: baseline;
    gap: 10px;
  }
  .page-title-group h2 {
    font-size: 22px;
    color: var(--ink-primary);
  }
  .count-pill {
    font-size: 12px;
    color: var(--ink-secondary);
    background: var(--bg-elevated);
    padding: 2px 8px;
    border-radius: 12px;
  }
  .toolbar-controls {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px;
  }
  .filter-pills {
    display: inline-flex;
    background: var(--bg-elevated);
    padding: 3px;
    border-radius: 8px;
    gap: 2px;
  }
  .pill-btn {
    padding: 5px 11px;
    font-size: 12px;
    font-weight: 500;
    border: none;
    border-radius: 6px;
    background: transparent;
    color: var(--ink-secondary);
    cursor: pointer;
    transition: all 0.15s ease;
  }
  .pill-btn.active {
    background: var(--bg-surface);
    color: var(--ink-primary);
    box-shadow: 0 1px 2px rgba(0,0,0,0.08);
  }
  .books-grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(175px, 1fr));
    gap: 24px 20px;
  }
  .books-list {
    display: flex;
    flex-direction: column;
    gap: 12px;
  }
  .book-card {
    display: flex;
    flex-direction: column;
    gap: 10px;
  }
  .books-list .book-card {
    flex-direction: row;
    align-items: center;
    background: var(--bg-surface);
    border: 1px solid var(--border-ink);
    border-radius: 8px;
    padding: 12px;
    gap: 16px;
  }
  .book-cover {
    position: relative;
    aspect-ratio: 2 / 3;
    border-radius: 3px 6px 6px 3px;
    overflow: hidden;
    background: linear-gradient(145deg, #2c353d 0%, #1a2026 100%);
    box-shadow: var(--cover-shadow);
    border-left: 3px solid rgba(0, 0, 0, 0.25);
    display: flex;
    flex-direction: column;
    justify-content: space-between;
    padding: 14px 12px;
    color: #f6f4ee;
  }
  .books-list .book-cover {
    width: 68px;
    flex-shrink: 0;
    padding: 6px;
  }
  .book-cover img {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    object-fit: cover;
    z-index: 1;
  }
  .cover-fallback {
    position: relative;
    z-index: 0;
    display: flex;
    flex-direction: column;
    justify-content: space-between;
    height: 100%;
  }
  .cover-title {
    font-family: var(--font-serif);
    font-size: 14px;
    line-height: 1.25;
    font-weight: 600;
    display: -webkit-box;
    -webkit-line-clamp: 4;
    -webkit-box-orient: vertical;
    overflow: hidden;
  }
  .books-list .cover-title {
    font-size: 10px;
    -webkit-line-clamp: 3;
  }
  .cover-author {
    font-size: 11px;
    opacity: 0.78;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .books-list .cover-author {
    display: none;
  }
  .format-badge {
    position: absolute;
    top: 8px;
    right: 8px;
    z-index: 2;
    font-size: 10px;
    font-weight: 700;
    letter-spacing: 0.5px;
    padding: 2px 6px;
    border-radius: 3px;
    background: rgba(26, 26, 26, 0.85);
    color: #ffffff;
  }
  .source-badge {
    position: absolute;
    bottom: 8px;
    left: 8px;
    z-index: 2;
    font-size: 10px;
    font-weight: 600;
    padding: 2px 6px;
    border-radius: 3px;
    background: rgba(255, 255, 255, 0.92);
    color: #1a1a1a;
  }
  .source-badge.elivros {
    background: #e47911;
    color: #ffffff;
  }
  .book-meta {
    display: flex;
    flex-direction: column;
    gap: 3px;
    flex: 1;
    min-width: 0;
  }
  .book-title {
    font-family: var(--font-serif);
    font-size: 14px;
    font-weight: 600;
    color: var(--ink-primary);
    display: -webkit-box;
    -webkit-line-clamp: 2;
    -webkit-box-orient: vertical;
    overflow: hidden;
  }
  .book-author {
    font-size: 12px;
    color: var(--ink-secondary);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .book-sub {
    font-size: 11px;
    color: var(--ink-muted);
  }
  .book-actions {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
    margin-top: 4px;
  }
  .btn-kindle-primary {
    flex: 1;
    min-width: 105px;
    padding: 7px 10px;
    border-radius: 6px;
    border: 1px solid var(--kindle-navy);
    background: var(--kindle-navy);
    color: #ffffff;
    font-size: 12px;
    font-weight: 500;
    cursor: pointer;
    text-align: center;
    transition: opacity 0.15s ease;
  }
  .btn-kindle-primary:hover:not(:disabled) {
    opacity: 0.9;
  }
  .btn-kindle-primary:disabled {
    opacity: 0.55;
    cursor: not-allowed;
  }
  .btn-kindle-secondary {
    padding: 7px 10px;
    border-radius: 6px;
    border: 1px solid var(--border-ink);
    background: var(--bg-surface);
    color: var(--ink-primary);
    font-size: 12px;
    font-weight: 500;
    cursor: pointer;
    transition: background 0.15s ease;
  }
  .btn-kindle-secondary:hover:not(:disabled) {
    background: var(--bg-elevated);
  }
  .btn-kindle-secondary:disabled {
    opacity: 0.5;
    cursor: not-allowed;
  }
  .banner {
    padding: 12px 16px;
    border-radius: 8px;
    margin-bottom: 16px;
    font-size: 13px;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
  }
  .banner.success {
    background: var(--success-bg);
    color: var(--success-ink);
    border: 1px solid currentColor;
  }
  .banner.error {
    background: var(--error-bg);
    color: var(--error-ink);
    border: 1px solid currentColor;
  }
  .empty-state {
    text-align: center;
    padding: 48px 20px;
    background: var(--bg-surface);
    border: 1px dashed var(--border-ink);
    border-radius: 10px;
    color: var(--ink-secondary);
  }
  .empty-state h3 {
    font-size: 18px;
    color: var(--ink-primary);
    margin-bottom: 6px;
  }
  .empty-state p {
    margin: 0 0 16px 0;
    font-size: 14px;
  }
`;

@Component({
  standalone: true,
  imports: [CommonModule, RouterLink],
  template: `
    <div class="page-header">
      <div class="page-title-group">
        <h2>Minha Biblioteca</h2>
        <span class="count-pill">{{ filteredBooks.length }} {{ filteredBooks.length === 1 ? 'livro' : 'livros' }}</span>
      </div>

      <div class="toolbar-controls">
        <div class="filter-pills" role="group" aria-label="Filtrar por formato">
          <button type="button" class="pill-btn" [class.active]="formatFilter === 'ALL'" (click)="formatFilter = 'ALL'">Todos</button>
          <button type="button" class="pill-btn" [class.active]="formatFilter === 'EPUB'" (click)="formatFilter = 'EPUB'">EPUB</button>
          <button type="button" class="pill-btn" [class.active]="formatFilter === 'PDF'" (click)="formatFilter = 'PDF'">PDF</button>
        </div>

        <div class="filter-pills" role="group" aria-label="Modo de visualização">
          <button type="button" class="pill-btn" [class.active]="viewMode === 'grid'" (click)="viewMode = 'grid'">Grade</button>
          <button type="button" class="pill-btn" [class.active]="viewMode === 'list'" (click)="viewMode = 'list'">Lista</button>
        </div>
      </div>
    </div>

    <div class="banner success" *ngIf="feedbackMsg">
      <span>{{ feedbackMsg }}</span>
      <button type="button" class="pill-btn" (click)="feedbackMsg = ''">Fechar</button>
    </div>

    <div class="banner error" *ngIf="errorMsg">
      <span>{{ errorMsg }}</span>
      <a routerLink="/settings" class="btn-kindle-secondary">Configurar Kindle</a>
    </div>

    <div [class]="viewMode === 'grid' ? 'books-grid' : 'books-list'" *ngIf="filteredBooks.length > 0">
      <article class="book-card" *ngFor="let book of filteredBooks">
        <div class="book-cover">
          <img *ngIf="book.coverUrl && !brokenCovers[book.id]" [src]="book.coverUrl" [alt]="book.title" (error)="brokenCovers[book.id] = true" />
          <div class="cover-fallback">
            <div class="cover-title">{{ book.title }}</div>
            <div class="cover-author">{{ book.author || 'Autor desconhecido' }}</div>
          </div>
          <span class="format-badge">{{ book.extension || 'EPUB' }}</span>
        </div>

        <div class="book-meta">
          <div class="book-title" [title]="book.title">{{ book.title }}</div>
          <div class="book-author">{{ book.author || 'Autor desconhecido' }}</div>
          <div class="book-sub">{{ book.filesize || 'Pronto' }} • Na biblioteca</div>

          <div class="book-actions">
            <button
              type="button"
              class="btn-kindle-primary"
              [disabled]="sending[book.id]"
              (click)="sendToKindle(book)"
            >
              {{ sending[book.id] ? 'Enviando...' : sent[book.id] ? 'Enviado!' : 'Enviar p/ Kindle' }}
            </button>

            <button type="button" class="btn-kindle-secondary" (click)="downloadFile(book)">
              Baixar
            </button>

            <button
              type="button"
              class="btn-kindle-secondary"
              *ngIf="book.extension !== 'EPUB' && !converting[book.id]"
              (click)="convertToEpub(book)"
            >
              Converter EPUB
            </button>
            <span class="book-sub" *ngIf="converting[book.id]">Convertendo...</span>
          </div>
        </div>
      </article>
    </div>

    <div class="empty-state" *ngIf="filteredBooks.length === 0">
      <h3>Sua biblioteca Kindle está vazia</h3>
      <p>Busque livros no eLivros ou na Internet para baixar e enviar ao seu Kindle.</p>
      <a routerLink="/search" class="btn-kindle-primary" style="display:inline-block;text-decoration:none;">Descobrir Livros</a>
    </div>
  `,
  styles: [KINDLE_SHARED_STYLES]
})
export class LibraryComponent implements OnInit {
  books: any[] = [];
  formatFilter: 'ALL' | 'EPUB' | 'PDF' = 'ALL';
  viewMode: 'grid' | 'list' = 'grid';
  converting: { [id: number]: boolean } = {};
  sending: { [id: number]: boolean } = {};
  sent: { [id: number]: boolean } = {};
  brokenCovers: { [id: number]: boolean } = {};
  feedbackMsg = '';
  errorMsg = '';

  constructor(private minerva: MinervaService, private cdr: ChangeDetectorRef) {}

  get filteredBooks(): any[] {
    if (this.formatFilter === 'ALL') return this.books;
    return this.books.filter(b => (b.extension || '').toUpperCase() === this.formatFilter);
  }

  ngOnInit() {
    this.loadLibrary();
    this.minerva.getMessages().subscribe(msg => {
      if (msg.type === 'UPDATE_QUEUE') {
        this.loadLibrary();
      }
    });
  }

  loadLibrary() {
    this.minerva.getLibrary().subscribe(data => {
      this.books = data || [];
      this.books.forEach(b => {
        if (b.extension === 'EPUB') delete this.converting[b.id];
      });
      this.cdr.detectChanges();
    });
  }

  downloadFile(book: any) {
    window.location.href = `/api/download-file?id=${book.id}`;
  }

  convertToEpub(book: any) {
    this.converting[book.id] = true;
    this.minerva.convertBook(book.id).subscribe();
  }

  sendToKindle(book: any) {
    this.sending[book.id] = true;
    this.feedbackMsg = '';
    this.errorMsg = '';
    this.minerva.sendToKindle(book.id).subscribe({
      next: (res) => {
        this.sending[book.id] = false;
        this.sent[book.id] = true;
        this.feedbackMsg = `"${book.title}" enviado para ${res?.to || 'seu Kindle'}!`;
        this.cdr.detectChanges();
      },
      error: (err) => {
        this.sending[book.id] = false;
        this.errorMsg = err?.error?.error || 'Erro ao enviar para o Kindle. Verifique as configurações SMTP.';
        this.cdr.detectChanges();
      }
    });
  }
}

@Component({
  standalone: true,
  imports: [CommonModule, FormsModule],
  template: `
    <div class="page-header">
      <div class="page-title-group">
        <h2>Descobrir Livros</h2>
        <span class="count-pill" *ngIf="searched && !loading">{{ filteredResults.length }} resultados</span>
      </div>

      <div class="toolbar-controls">
        <div class="filter-pills" role="group" aria-label="Filtrar por fonte">
          <button type="button" class="pill-btn" [class.active]="sourceFilter === 'ALL'" (click)="sourceFilter = 'ALL'">Todas</button>
          <button type="button" class="pill-btn" [class.active]="sourceFilter === 'ELIVROS'" (click)="sourceFilter = 'ELIVROS'">eLivros</button>
          <button type="button" class="pill-btn" [class.active]="sourceFilter === 'LIBGEN'" (click)="sourceFilter = 'LIBGEN'">LibGen</button>
        </div>
      </div>
    </div>

    <form class="search-panel" (ngSubmit)="onSearch()">
      <input
        type="search"
        [(ngModel)]="searchQuery"
        name="searchQuery"
        placeholder="Digite o título, autor ou assunto (ex: Dom Casmurro, Clean Code)..."
        class="kindle-input"
      />
      <button type="submit" class="btn-kindle-primary" style="flex:0 0 auto;padding:10px 20px;" [disabled]="loading">
        {{ loading ? 'Buscando...' : 'Buscar' }}
      </button>
    </form>

    <div class="banner success" *ngIf="queuedMsg">
      <span>{{ queuedMsg }}</span>
      <button type="button" class="pill-btn" (click)="queuedMsg = ''">Fechar</button>
    </div>

    <div class="books-grid" *ngIf="!loading && filteredResults.length > 0">
      <article class="book-card" *ngFor="let book of filteredResults; let i = index">
        <div class="book-cover">
          <img *ngIf="book.coverUrl && !brokenCovers[i]" [src]="book.coverUrl" [alt]="book.title" (error)="brokenCovers[i] = true" />
          <div class="cover-fallback">
            <div class="cover-title">{{ book.title || 'Sem Título' }}</div>
            <div class="cover-author">{{ book.author || 'Desconhecido' }}</div>
          </div>
          <span class="format-badge">{{ book.extension || 'EPUB' }}</span>
          <span class="source-badge" [class.elivros]="isElivros(book)">
            {{ isElivros(book) ? 'eLivros' : 'LibGen' }}
          </span>
        </div>

        <div class="book-meta">
          <div class="book-title" [title]="book.title">{{ book.title || 'Sem Título' }}</div>
          <div class="book-author">{{ book.author || 'Desconhecido' }}</div>
          <div class="book-sub">{{ book.filesize || 'EPUB' }} • {{ book.language || 'Português' }}</div>
          <div class="book-actions">
            <button
              type="button"
              class="btn-kindle-primary"
              [disabled]="queuedMap[book.downloadUrl]"
              (click)="download(book)"
            >
              {{ queuedMap[book.downloadUrl] ? 'Na fila ✓' : '+ Baixar p/ Biblioteca' }}
            </button>
          </div>
        </div>
      </article>
    </div>

    <div class="empty-state" *ngIf="loading">
      <h3>Consultando eLivros e LibGen...</h3>
      <p>Buscando edições em EPUB e PDF disponíveis.</p>
    </div>

    <div class="empty-state" *ngIf="!loading && searched && filteredResults.length === 0">
      <h3>Nenhum livro encontrado</h3>
      <p>Tente outro termo de busca ou altere o filtro de fonte.</p>
    </div>

    <div class="empty-state" *ngIf="!loading && !searched">
      <h3>Explore o acervo</h3>
      <p>Pesquise por qualquer livro acima. Os resultados vêm do eLivros.info e da Internet (LibGen).</p>
    </div>
  `,
  styles: [
    KINDLE_SHARED_STYLES,
    `
      .search-panel {
        display: flex;
        gap: 10px;
        margin-bottom: 24px;
      }
      .kindle-input {
        flex: 1;
        padding: 10px 14px;
        border-radius: 8px;
        border: 1px solid var(--border-ink);
        background: var(--bg-surface);
        color: var(--ink-primary);
        font-size: 14px;
      }
      .kindle-input:focus {
        outline: none;
        border-color: var(--kindle-accent);
      }
    `
  ]
})
export class SearchComponent implements OnInit {
  searchQuery = '';
  results: any[] = [];
  loading = false;
  searched = false;
  sourceFilter: 'ALL' | 'ELIVROS' | 'LIBGEN' = 'ALL';
  queuedMap: { [url: string]: boolean } = {};
  brokenCovers: { [idx: number]: boolean } = {};
  queuedMsg = '';

  constructor(private minerva: MinervaService, private route: ActivatedRoute) {}

  ngOnInit() {
    this.route.queryParams.subscribe(params => {
      if (params['q'] && params['q'] !== this.searchQuery) {
        this.searchQuery = params['q'];
        this.onSearch();
      }
    });
  }

  isElivros(book: any): boolean {
    return (book?.downloadUrl || '').includes('elivros.info');
  }

  get filteredResults(): any[] {
    if (this.sourceFilter === 'ELIVROS') return this.results.filter(b => this.isElivros(b));
    if (this.sourceFilter === 'LIBGEN') return this.results.filter(b => !this.isElivros(b));
    return this.results;
  }

  onSearch() {
    if (!this.searchQuery.trim()) return;
    this.loading = true;
    this.searched = true;
    this.results = [];
    this.brokenCovers = {};

    this.minerva.searchBooks(this.searchQuery).subscribe({
      next: (data) => {
        this.results = data || [];
        this.loading = false;
      },
      error: (err) => {
        console.error('Search failed', err);
        this.loading = false;
      }
    });
  }

  download(book: any) {
    this.queuedMap[book.downloadUrl] = true;
    this.minerva.queueDownload(book).subscribe({
      next: () => {
        this.queuedMsg = `"${book.title}" foi enviado para a fila de downloads!`;
      },
      error: (err) => {
        delete this.queuedMap[book.downloadUrl];
        console.error('Erro ao baixar:', err);
      }
    });
  }
}

@Component({
  standalone: true,
  imports: [CommonModule],
  template: `
    <div class="page-header">
      <div class="page-title-group">
        <h2>Fila de Downloads</h2>
        <span class="count-pill">{{ queue.length }} itens</span>
      </div>
    </div>

    <div class="queue-list" *ngIf="queue.length > 0">
      <div class="queue-item" *ngFor="let item of queue">
        <div class="q-info">
          <div>
            <strong>{{ item.title }}</strong>
            <div class="book-sub">{{ item.author || 'Desconhecido' }} • {{ item.extension || 'EPUB' }}</div>
          </div>
          <span class="status-chip" [class.error]="item.status === 'Error'">
            {{ item.status === 'Downloading' ? 'Baixando (' + (progressMap[item.id] || 0) + '%)' : item.status === 'Queued' ? 'Na fila' : 'Erro' }}
          </span>
        </div>
        <div class="progress-track">
          <div class="progress-fill" [style.width.%]="progressMap[item.id] || (item.status === 'Downloading' ? 5 : 0)"></div>
        </div>
      </div>
    </div>

    <div class="empty-state" *ngIf="queue.length === 0">
      <h3>Nenhum download em andamento</h3>
      <p>Quando você adicionar livros na aba Descobrir, o progresso aparecerá aqui em tempo real.</p>
    </div>
  `,
  styles: [
    KINDLE_SHARED_STYLES,
    `
      .queue-list { display: flex; flex-direction: column; gap: 12px; }
      .queue-item {
        background: var(--bg-surface);
        padding: 16px;
        border-radius: 8px;
        border: 1px solid var(--border-ink);
      }
      .q-info {
        display: flex;
        justify-content: space-between;
        align-items: flex-start;
        gap: 12px;
        margin-bottom: 10px;
      }
      .status-chip {
        font-size: 12px;
        font-weight: 600;
        padding: 3px 8px;
        border-radius: 12px;
        background: var(--bg-elevated);
        color: var(--ink-primary);
        white-space: nowrap;
      }
      .status-chip.error {
        background: var(--error-bg);
        color: var(--error-ink);
      }
      .progress-track {
        height: 6px;
        background: var(--bg-elevated);
        border-radius: 3px;
        overflow: hidden;
      }
      .progress-fill {
        height: 100%;
        background: var(--kindle-amber);
        transition: width 0.25s ease;
      }
    `
  ]
})
export class QueueComponent implements OnInit {
  queue: any[] = [];
  progressMap: { [id: number]: number } = {};

  constructor(private minerva: MinervaService, private cdr: ChangeDetectorRef) {}

  ngOnInit() {
    this.loadQueue();
    this.minerva.getMessages().subscribe(msg => {
      if (msg.type === 'UPDATE_QUEUE') {
        this.loadQueue();
      } else if (msg.type === 'PROGRESS') {
        this.progressMap[msg.payload.id] = msg.payload.percent;
        this.cdr.detectChanges();
      }
    });
  }

  loadQueue() {
    this.minerva.getQueue().subscribe(data => {
      this.queue = data || [];
      this.cdr.detectChanges();
    });
  }
}

@Component({
  standalone: true,
  imports: [CommonModule, FormsModule],
  template: `
    <div class="page-header">
      <div class="page-title-group">
        <h2>Configurações do Kindle</h2>
      </div>
    </div>

    <div class="settings-layout">
      <form class="settings-card" (ngSubmit)="save()">
        <div class="banner success" *ngIf="savedMsg">
          <span>{{ savedMsg }}</span>
        </div>

        <div class="field">
          <label for="kindleEmail">Email do seu Kindle (destino)</label>
          <input id="kindleEmail" name="kindleEmail" type="email" [(ngModel)]="settings.kindleEmail" class="kindle-input" placeholder="seunome@kindle.com" />
        </div>

        <div class="field">
          <label for="smtpFromEmail">Email remetente (Seu endereço autorizado)</label>
          <input id="smtpFromEmail" name="smtpFromEmail" type="email" [(ngModel)]="settings.smtpFromEmail" class="kindle-input" placeholder="arthas_52538dec@euploading.com" />
        </div>

        <div class="field-row">
          <div class="field" style="flex:2;">
            <label for="smtpServer">Servidor SMTP</label>
            <input id="smtpServer" name="smtpServer" type="text" [(ngModel)]="settings.smtpServer" class="kindle-input" placeholder="ex: smtp.gmail.com" />
          </div>
          <div class="field" style="flex:1;">
            <label for="smtpPort">Porta SMTP</label>
            <input id="smtpPort" name="smtpPort" type="number" [(ngModel)]="settings.smtpPort" class="kindle-input" placeholder="587" />
          </div>
        </div>

        <div class="field">
          <label for="smtpUser">Usuário SMTP</label>
          <input id="smtpUser" name="smtpUser" type="text" [(ngModel)]="settings.smtpUser" class="kindle-input" placeholder="usuário ou email de autenticação SMTP" />
        </div>

        <div class="field">
          <label for="smtpPassword">Senha SMTP (ou App Password)</label>
          <input id="smtpPassword" name="smtpPassword" type="password" [(ngModel)]="settings.smtpPassword" class="kindle-input" placeholder="••••••••" />
        </div>

        <button type="submit" class="btn-kindle-primary" style="padding:10px 16px;font-size:14px;">
          Salvar Configurações
        </button>
      </form>

      <aside class="info-card">
        <h3>Como funciona o envio para o Kindle</h3>
        <p>
          O Minerva envia o arquivo <strong>EPUB</strong> diretamente para o seu Kindle via e-mail:
        </p>
        <ul>
          <li><strong>Remetente:</strong> <code>{{ settings.smtpFromEmail || 'arthas_52538dec@euploading.com' }}</code></li>
          <li><strong>Destino Kindle:</strong> <code>{{ settings.kindleEmail || 'yago.marialva_dbb9c6@kindle.com' }}</code></li>
        </ul>
        <p>
          Certifique-se de que o e-mail remetente esteja adicionado na lista de <em>E-mails de Documentos Pessoais Aprovados</em> nas configurações da sua conta Amazon, e preencha os dados do servidor SMTP ao lado para disparar os envios.
        </p>
      </aside>
    </div>
  `,
  styles: [
    KINDLE_SHARED_STYLES,
    `
      .settings-layout {
        display: grid;
        grid-template-columns: minmax(0, 1.4fr) minmax(0, 1fr);
        gap: 24px;
        align-items: start;
      }
      @media (max-width: 800px) {
        .settings-layout { grid-template-columns: 1fr; }
      }
      .settings-card, .info-card {
        background: var(--bg-surface);
        border: 1px solid var(--border-ink);
        border-radius: 10px;
        padding: 20px;
        display: flex;
        flex-direction: column;
        gap: 14px;
      }
      .field {
        display: flex;
        flex-direction: column;
        gap: 5px;
      }
      .field-row {
        display: flex;
        gap: 12px;
      }
      .field label {
        font-size: 13px;
        font-weight: 600;
        color: var(--ink-primary);
      }
      .kindle-input {
        padding: 9px 12px;
        border-radius: 6px;
        border: 1px solid var(--border-ink);
        background: var(--bg-paper);
        color: var(--ink-primary);
        font-size: 14px;
      }
      .kindle-input:focus {
        outline: none;
        border-color: var(--kindle-accent);
        background: var(--bg-surface);
      }
      .info-card h3 {
        font-size: 17px;
        color: var(--ink-primary);
      }
      .info-card p, .info-card li {
        font-size: 13px;
        color: var(--ink-secondary);
        margin: 0;
      }
      .info-card ul {
        margin: 0;
        padding-left: 18px;
        display: flex;
        flex-direction: column;
        gap: 6px;
      }
      code {
        background: var(--bg-elevated);
        padding: 2px 6px;
        border-radius: 4px;
        font-size: 12px;
        color: var(--ink-primary);
      }
    `
  ]
})
export class SettingsComponent implements OnInit {
  settings: any = {
    kindleEmail: 'yago.marialva_dbb9c6@kindle.com',
    smtpFromEmail: 'arthas_52538dec@euploading.com',
    smtpServer: '',
    smtpPort: 587,
    smtpUser: '',
    smtpPassword: ''
  };
  savedMsg = '';

  constructor(private minerva: MinervaService) {}

  ngOnInit() {
    this.minerva.getSettings().subscribe(data => {
      if (data) {
        this.settings = {
          ...this.settings,
          ...data,
          kindleEmail: data.kindleEmail || 'yago.marialva_dbb9c6@kindle.com',
          smtpFromEmail: data.smtpFromEmail || 'arthas_52538dec@euploading.com',
          smtpPort: data.smtpPort || 587
        };
      }
    });
  }

  save() {
    this.savedMsg = '';
    this.minerva.saveSettings(this.settings).subscribe(() => {
      this.savedMsg = 'Configurações do Kindle salvas com sucesso!';
    });
  }
}

export const routes: Routes = [
  { path: 'search', component: SearchComponent },
  { path: 'library', component: LibraryComponent },
  { path: 'queue', component: QueueComponent },
  { path: 'settings', component: SettingsComponent },
  { path: '', redirectTo: '/library', pathMatch: 'full' }
];
