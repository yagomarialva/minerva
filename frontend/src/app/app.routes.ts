import { Routes, ActivatedRoute, RouterLink } from '@angular/router';
import { Component, OnInit, ChangeDetectorRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { MinervaService } from './services/minerva.service';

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
  `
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
