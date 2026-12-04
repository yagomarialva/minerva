import { Routes, ActivatedRoute, RouterLink } from '@angular/router';
import { Component, OnInit, ChangeDetectorRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { MinervaService } from './services/minerva.service';

@Component({
  standalone: true,
  imports: [CommonModule, FormsModule, RouterLink],
  template: `
    <div class="page-header">
      <div class="page-title-group">
        <h2>Minha Biblioteca</h2>
        <span class="count-pill">{{ filteredBooks.length }} {{ filteredBooks.length === 1 ? 'livro' : 'livros' }}</span>
      </div>

      <div class="toolbar-controls">
        <input
          type="search"
          [(ngModel)]="librarySearch"
          placeholder="Filtrar biblioteca..."
          aria-label="Filtrar livros na biblioteca"
          style="padding:6px 10px;border-radius:6px;border:1px solid var(--border-ink);background:var(--bg-surface);color:var(--ink-primary);font-size:13px;"
        />

        <div class="filter-pills" role="group" aria-label="Filtrar por formato">
          <button type="button" class="pill-btn" [class.active]="formatFilter === 'ALL'" (click)="formatFilter = 'ALL'">Todos</button>
          <button type="button" class="pill-btn" [class.active]="formatFilter === 'EPUB'" (click)="formatFilter = 'EPUB'">EPUB</button>
          <button type="button" class="pill-btn" [class.active]="formatFilter === 'PDF'" (click)="formatFilter = 'PDF'">PDF</button>
        </div>

        <div class="filter-pills" role="group" aria-label="Modo de visualização">
          <button type="button" class="pill-btn" [class.active]="viewMode === 'grid'" (click)="viewMode = 'grid'">Grade</button>
          <button type="button" class="pill-btn" [class.active]="viewMode === 'list'" (click)="viewMode = 'list'">Lista</button>
        </div>

        <button type="button" class="btn-kindle-primary" style="flex:0 0 auto;" (click)="openCreateModal()">
          + Adicionar Livro
        </button>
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
          <img
            *ngIf="book.coverUrl && !brokenCovers[book.id]"
            [src]="book.coverUrl"
            [alt]="book.title"
            referrerpolicy="no-referrer"
            (error)="brokenCovers[book.id] = true"
          />
          <div class="cover-fallback">
            <div class="cover-title">{{ book.title }}</div>
            <div class="cover-author">{{ book.author || 'Autor desconhecido' }}</div>
          </div>
          <span class="format-badge">{{ book.extension || 'EPUB' }}</span>
        </div>

        <div class="book-meta">
          <div class="book-title" [title]="book.title">{{ book.title }}</div>
          <div class="book-author">{{ book.author || 'Autor desconhecido' }}</div>
          <div class="book-sub">{{ book.filesize || 'Pronto' }} • {{ book.language || 'Português' }}</div>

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

            <button type="button" class="btn-kindle-secondary" (click)="openEditModal(book)">
              Editar
            </button>

            <button type="button" class="btn-kindle-danger" (click)="confirmDelete(book)">
              Excluir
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
      <p>Busque livros no eLivros ou na Internet, ou envie um arquivo EPUB/PDF do seu computador.</p>
      <div style="display:flex;gap:10px;justify-content:center;flex-wrap:wrap;">
        <a routerLink="/search" class="btn-kindle-primary" style="flex:0 0 auto;text-decoration:none;padding:9px 16px;">Descobrir Livros</a>
        <button type="button" class="btn-kindle-secondary" (click)="openCreateModal()">+ Adicionar Livro</button>
      </div>
    </div>

    <!-- Modal: Adicionar Livro -->
    <div class="kindle-modal-backdrop" *ngIf="showCreateModal" (click)="closeModals()">
      <form class="kindle-modal" (click)="$event.stopPropagation()" (ngSubmit)="submitCreate()">
        <div class="modal-header">
          <h3>Adicionar Livro à Biblioteca</h3>
          <button type="button" class="pill-btn" (click)="closeModals()">✕</button>
        </div>

        <div class="field">
          <label for="newBookFile">Arquivo do livro (EPUB, PDF, MOBI, AZW3) *</label>
          <input id="newBookFile" type="file" accept=".epub,.pdf,.mobi,.azw3" (change)="onNewFileSelected($event)" required />
        </div>

        <div class="field">
          <label for="newBookTitle">Título</label>
          <input id="newBookTitle" type="text" [(ngModel)]="createForm.title" name="newTitle" placeholder="Deixe em branco para usar o nome do arquivo" />
        </div>

        <div class="field">
          <label for="newBookAuthor">Autor</label>
          <input id="newBookAuthor" type="text" [(ngModel)]="createForm.author" name="newAuthor" placeholder="Nome do autor" />
        </div>

        <div class="field">
          <label for="newBookCover">Capa personalizada (opcional — EPUBs extraem automaticamente)</label>
          <input id="newBookCover" type="file" accept="image/*" (change)="onNewCoverSelected($event)" />
        </div>

        <div class="modal-actions">
          <button type="button" class="btn-kindle-secondary" (click)="closeModals()">Cancelar</button>
          <button type="submit" class="btn-kindle-primary" style="flex:0 0 auto;" [disabled]="savingCrud || !createFile">
            {{ savingCrud ? 'Salvando...' : 'Adicionar Livro' }}
          </button>
        </div>
      </form>
    </div>

    <!-- Modal: Editar Livro -->
    <div class="kindle-modal-backdrop" *ngIf="editingBook" (click)="closeModals()">
      <form class="kindle-modal" (click)="$event.stopPropagation()" (ngSubmit)="submitEdit()">
        <div class="modal-header">
          <h3>Editar Livro</h3>
          <button type="button" class="pill-btn" (click)="closeModals()">✕</button>
        </div>

        <div class="field">
          <label for="editTitle">Título</label>
          <input id="editTitle" type="text" [(ngModel)]="editForm.title" name="editTitle" required />
        </div>

        <div class="field">
          <label for="editAuthor">Autor</label>
          <input id="editAuthor" type="text" [(ngModel)]="editForm.author" name="editAuthor" />
        </div>

        <div class="field">
          <label for="editLanguage">Idioma</label>
          <input id="editLanguage" type="text" [(ngModel)]="editForm.language" name="editLanguage" />
        </div>

        <div class="field">
          <label for="editCoverUrl">URL da Capa (opcional)</label>
          <input id="editCoverUrl" type="url" [(ngModel)]="editForm.coverUrl" name="editCoverUrl" placeholder="https://..." />
        </div>

        <div class="field">
          <label for="editCoverFile">Ou enviar nova imagem de capa</label>
          <input id="editCoverFile" type="file" accept="image/*" (change)="onEditCoverSelected($event)" />
        </div>

        <div class="modal-actions">
          <button type="button" class="btn-kindle-secondary" (click)="closeModals()">Cancelar</button>
          <button type="submit" class="btn-kindle-primary" style="flex:0 0 auto;" [disabled]="savingCrud">
            {{ savingCrud ? 'Salvando...' : 'Salvar Alterações' }}
          </button>
        </div>
      </form>
    </div>

    <!-- Modal: Confirmar Exclusão -->
    <div class="kindle-modal-backdrop" *ngIf="deletingBook" (click)="closeModals()">
      <div class="kindle-modal" (click)="$event.stopPropagation()">
        <div class="modal-header">
          <h3>Excluir Livro</h3>
          <button type="button" class="pill-btn" (click)="closeModals()">✕</button>
        </div>
        <p style="margin:0;font-size:14px;color:var(--ink-secondary);">
          Tem certeza que deseja excluir <strong>{{ deletingBook.title }}</strong> da sua biblioteca? O arquivo também será removido do disco.
        </p>
        <div class="modal-actions">
          <button type="button" class="btn-kindle-secondary" (click)="closeModals()">Cancelar</button>
          <button type="button" class="btn-kindle-danger" [disabled]="savingCrud" (click)="submitDelete()">
            {{ savingCrud ? 'Excluindo...' : 'Excluir Definitivamente' }}
          </button>
        </div>
      </div>
    </div>
  `
})
export class LibraryComponent implements OnInit {
  books: any[] = [];
  librarySearch = '';
  formatFilter: 'ALL' | 'EPUB' | 'PDF' = 'ALL';
  viewMode: 'grid' | 'list' = 'grid';
  converting: { [id: number]: boolean } = {};
  sending: { [id: number]: boolean } = {};
  sent: { [id: number]: boolean } = {};
  brokenCovers: { [id: number]: boolean } = {};
  feedbackMsg = '';
  errorMsg = '';

  showCreateModal = false;
  createForm = { title: '', author: '' };
  createFile: File | null = null;
  createCoverFile: File | null = null;

  editingBook: any = null;
  editForm = { title: '', author: '', language: '', coverUrl: '' };
  editCoverFile: File | null = null;

  deletingBook: any = null;
  savingCrud = false;

  constructor(private minerva: MinervaService, private cdr: ChangeDetectorRef) {}

  get filteredBooks(): any[] {
    const q = this.librarySearch.trim().toLowerCase();
    return this.books.filter(b => {
      if (this.formatFilter !== 'ALL' && (b.extension || '').toUpperCase() !== this.formatFilter) {
        return false;
      }
      if (q) {
        const hay = `${b.title || ''} ${b.author || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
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
      this.brokenCovers = {};
      this.books.forEach(b => {
        if (b.extension === 'EPUB') delete this.converting[b.id];
      });
      this.cdr.detectChanges();
    });
  }

  openCreateModal() {
    this.createForm = { title: '', author: '' };
    this.createFile = null;
    this.createCoverFile = null;
    this.showCreateModal = true;
  }

  onNewFileSelected(event: any) {
    this.createFile = event?.target?.files?.[0] || null;
  }

  onNewCoverSelected(event: any) {
    this.createCoverFile = event?.target?.files?.[0] || null;
  }

  submitCreate() {
    if (!this.createFile) return;
    this.savingCrud = true;
    this.errorMsg = '';
    const fd = new FormData();
    fd.append('file', this.createFile);
    if (this.createForm.title.trim()) fd.append('title', this.createForm.title.trim());
    if (this.createForm.author.trim()) fd.append('author', this.createForm.author.trim());
    if (this.createCoverFile) fd.append('cover', this.createCoverFile);

    this.minerva.uploadBook(fd).subscribe({
      next: (created) => {
        this.savingCrud = false;
        this.showCreateModal = false;
        this.feedbackMsg = `"${created.title}" adicionado à biblioteca!`;
        this.loadLibrary();
      },
      error: (err) => {
        this.savingCrud = false;
        this.errorMsg = err?.error?.error || 'Erro ao adicionar livro.';
        this.cdr.detectChanges();
      }
    });
  }

  openEditModal(book: any) {
    this.editingBook = book;
    this.editForm = {
      title: book.title || '',
      author: book.author || '',
      language: book.language || 'Português',
      coverUrl: book.coverUrl || ''
    };
    this.editCoverFile = null;
  }

  onEditCoverSelected(event: any) {
    this.editCoverFile = event?.target?.files?.[0] || null;
  }

  submitEdit() {
    if (!this.editingBook) return;
    this.savingCrud = true;
    this.errorMsg = '';

    let payload: any;
    if (this.editCoverFile) {
      const fd = new FormData();
      fd.append('title', this.editForm.title);
      fd.append('author', this.editForm.author);
      fd.append('language', this.editForm.language);
      fd.append('cover', this.editCoverFile);
      payload = fd;
    } else {
      payload = { ...this.editForm };
    }

    this.minerva.updateBook(this.editingBook.id, payload).subscribe({
      next: (updated) => {
        this.savingCrud = false;
        this.editingBook = null;
        this.feedbackMsg = `"${updated.title}" atualizado!`;
        this.loadLibrary();
      },
      error: (err) => {
        this.savingCrud = false;
        this.errorMsg = err?.error?.error || 'Erro ao atualizar livro.';
        this.cdr.detectChanges();
      }
    });
  }

  confirmDelete(book: any) {
    this.deletingBook = book;
  }

  submitDelete() {
    if (!this.deletingBook) return;
    const title = this.deletingBook.title;
    this.savingCrud = true;
    this.minerva.deleteBook(this.deletingBook.id).subscribe({
      next: () => {
        this.savingCrud = false;
        this.deletingBook = null;
        this.feedbackMsg = `"${title}" removido da biblioteca.`;
        this.loadLibrary();
      },
      error: (err) => {
        this.savingCrud = false;
        this.errorMsg = err?.error?.error || 'Erro ao excluir livro.';
        this.cdr.detectChanges();
      }
    });
  }

  closeModals() {
    if (this.savingCrud) return;
    this.showCreateModal = false;
    this.editingBook = null;
    this.deletingBook = null;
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
          <img *ngIf="book.coverUrl && !brokenCovers[i]" [src]="book.coverUrl" [alt]="book.title" referrerpolicy="no-referrer" (error)="brokenCovers[i] = true" />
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

        <div class="filter-pills" role="group" aria-label="Modo de envio">
          <button type="button" class="pill-btn" [class.active]="mode === 'gmail'" (click)="setMode('gmail')">
            Gmail (Rápido)
          </button>
          <button type="button" class="pill-btn" [class.active]="mode === 'custom'" (click)="setMode('custom')">
            SMTP Personalizado
          </button>
        </div>

        <div class="field">
          <label for="kindleEmail">Email do seu Kindle (destino)</label>
          <input id="kindleEmail" name="kindleEmail" type="email" [(ngModel)]="settings.kindleEmail" class="kindle-input" placeholder="seunome@kindle.com" />
        </div>

        <ng-container *ngIf="mode === 'gmail'">
          <div class="field">
            <label for="gmailAddress">Seu e-mail Gmail (remetente autorizado na Amazon)</label>
            <input
              id="gmailAddress"
              name="gmailAddress"
              type="email"
              [(ngModel)]="gmailAddress"
              class="kindle-input"
              placeholder="seuemail@gmail.com"
              required
            />
          </div>

          <div class="field">
            <label for="gmailAppPassword">Senha de App do Google (16 letras)</label>
            <input
              id="gmailAppPassword"
              name="gmailAppPassword"
              type="password"
              [(ngModel)]="settings.smtpPassword"
              class="kindle-input"
              placeholder="xxxx xxxx xxxx xxxx"
            />
            <span class="book-sub">
              Gere em
              <a href="https://myaccount.google.com/apppasswords" target="_blank" rel="noopener noreferrer" style="color:var(--kindle-accent);">
                myaccount.google.com/apppasswords
              </a>
              (não use sua senha normal do Gmail).
            </span>
          </div>
        </ng-container>

        <ng-container *ngIf="mode === 'custom'">
          <div class="field">
            <label for="smtpFromEmail">Email remetente (Seu endereço autorizado)</label>
            <input id="smtpFromEmail" name="smtpFromEmail" type="email" [(ngModel)]="settings.smtpFromEmail" class="kindle-input" placeholder="seuemail@dominio.com" />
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
        </ng-container>

        <button type="submit" class="btn-kindle-primary" style="padding:10px 16px;font-size:14px;">
          Salvar Configurações
        </button>
      </form>

      <aside class="info-card">
        <h3>Como enviar com seu Gmail</h3>
        <p>
          O modo <strong>Gmail (Rápido)</strong> já preenche automaticamente o servidor <code>smtp.gmail.com</code> na porta <code>587</code>.
        </p>
        <ul>
          <li><strong>1.</strong> Ative a verificação em duas etapas na sua conta Google e crie uma <strong>Senha de App</strong> para o Minerva.</li>
          <li><strong>2.</strong> Informe seu <code>&#64;gmail.com</code> e a Senha de App ao lado.</li>
          <li><strong>3.</strong> Confirme que esse <code>&#64;gmail.com</code> está autorizado na Amazon em <em>Gerenciar seu conteúdo e dispositivos → Preferências → Configurações de documentos pessoais</em>.</li>
        </ul>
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
  mode: 'gmail' | 'custom' = 'gmail';
  gmailAddress = '';
  settings: any = {
    kindleEmail: 'yago.marialva_dbb9c6@kindle.com',
    smtpFromEmail: '',
    smtpServer: 'smtp.gmail.com',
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
          smtpPort: data.smtpPort || 587
        };
        if (!data.smtpServer || data.smtpServer === 'smtp.gmail.com') {
          this.mode = 'gmail';
          this.settings.smtpServer = 'smtp.gmail.com';
          if ((data.smtpUser || '').includes('@gmail.com')) {
            this.gmailAddress = data.smtpUser;
          } else if ((data.smtpFromEmail || '').includes('@gmail.com')) {
            this.gmailAddress = data.smtpFromEmail;
          }
        } else {
          this.mode = 'custom';
        }
      }
    });
  }

  setMode(m: 'gmail' | 'custom') {
    this.mode = m;
    if (m === 'gmail') {
      this.settings.smtpServer = 'smtp.gmail.com';
      this.settings.smtpPort = 587;
    }
  }

  save() {
    this.savedMsg = '';
    if (this.mode === 'gmail') {
      const email = this.gmailAddress.trim();
      this.settings.smtpServer = 'smtp.gmail.com';
      this.settings.smtpPort = 587;
      this.settings.smtpUser = email;
      this.settings.smtpFromEmail = email;
      if (this.settings.smtpPassword) {
        this.settings.smtpPassword = this.settings.smtpPassword.replace(/\s+/g, '');
      }
    }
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
