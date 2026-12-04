import { Component, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router, RouterOutlet, RouterLink, RouterLinkActive } from '@angular/router';

@Component({
  selector: 'app-root',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterOutlet, RouterLink, RouterLinkActive],
  template: `
    <div class="kindle-shell">
      <header class="kindle-header">
        <div class="header-inner">
          <a routerLink="/library" class="brand" aria-label="Início da Biblioteca Minerva Kindle">
            <svg class="brand-owl" viewBox="0 0 64 64" width="30" height="30" fill="none" aria-hidden="true">
              <path d="M16 14L23 20C25.8 18.7 28.8 18 32 18C35.2 18 38.2 18.7 41 20L48 14L46.5 25.5C48.7 28.8 50 32.8 50 37C50 47.5 41.9 54 32 54C22.1 54 14 47.5 14 37C14 32.8 15.3 28.8 17.5 25.5L16 14Z" fill="currentColor"/>
              <circle cx="24.5" cy="30.5" r="5" fill="var(--bg-surface)"/>
              <circle cx="39.5" cy="30.5" r="5" fill="var(--bg-surface)"/>
              <circle cx="24.5" cy="30.5" r="2.2" fill="var(--kindle-amber)"/>
              <circle cx="39.5" cy="30.5" r="2.2" fill="var(--kindle-amber)"/>
              <path d="M29.2 35.5L32 40.5L34.8 35.5H29.2Z" fill="var(--kindle-amber)"/>
              <path d="M25 45.5C27.2 47 29.5 47.5 32 47.5C34.5 47.5 36.8 47 39 45.5" stroke="var(--bg-surface)" stroke-width="2.2" stroke-linecap="round"/>
            </svg>
            <span class="brand-wordmark">kindle</span>
            <span class="brand-badge">MINERVA</span>
          </a>

          <form class="top-search" (ngSubmit)="submitQuickSearch()" role="search">
            <svg class="search-icon" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
              <circle cx="11" cy="11" r="8"></circle>
              <line x1="21" y1="21" x2="16.65" y2="16.65"></line>
            </svg>
            <input
              type="search"
              [(ngModel)]="quickQuery"
              name="quickQuery"
              placeholder="Buscar livros no eLivros e na Internet..."
              aria-label="Buscar livros"
            />
          </form>

          <button type="button" class="theme-toggle" (click)="toggleTheme()" [attr.aria-label]="darkMode ? 'Ativar Modo Papel' : 'Ativar Modo Escuro'">
            <span class="theme-dot"></span>
            <span class="theme-label">{{ darkMode ? 'Modo Papel' : 'Modo Escuro' }}</span>
          </button>
        </div>

        <nav class="kindle-tabs" aria-label="Navegação principal">
          <a routerLink="/library" routerLinkActive="active">
            <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
              <path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"></path>
              <path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"></path>
            </svg>
            <span>Biblioteca</span>
          </a>
          <a routerLink="/search" routerLinkActive="active">
            <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
              <circle cx="11" cy="11" r="8"></circle>
              <line x1="21" y1="21" x2="16.65" y2="16.65"></line>
            </svg>
            <span>Descobrir</span>
          </a>
          <a routerLink="/queue" routerLinkActive="active">
            <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
              <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path>
              <polyline points="7 10 12 15 17 10"></polyline>
              <line x1="12" y1="15" x2="12" y2="3"></line>
            </svg>
            <span>Downloads</span>
          </a>
          <a routerLink="/settings" routerLinkActive="active">
            <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
              <path d="M4 4h16c1.1 0 2 .9 2 2v12c0 1.1-.9 2-2 2H4c-1.1 0-2-.9-2-2V6c0-1.1.9-2 2-2z"></path>
              <polyline points="22,6 12,13 2,6"></polyline>
            </svg>
            <span>Kindle</span>
          </a>
        </nav>
      </header>

      <main class="kindle-main">
        <div class="main-inner">
          <router-outlet></router-outlet>
        </div>
      </main>
    </div>
  `,
  styleUrls: ['./app.component.scss']
})
export class AppComponent implements OnInit {
  quickQuery = '';
  darkMode = false;

  constructor(private router: Router) {}

  ngOnInit() {
    const saved = localStorage.getItem('minerva-theme');
    if (saved === 'dark') {
      this.darkMode = true;
      document.documentElement.setAttribute('data-theme', 'dark');
    }
  }

  toggleTheme() {
    this.darkMode = !this.darkMode;
    if (this.darkMode) {
      document.documentElement.setAttribute('data-theme', 'dark');
      localStorage.setItem('minerva-theme', 'dark');
    } else {
      document.documentElement.removeAttribute('data-theme');
      localStorage.setItem('minerva-theme', 'light');
    }
  }

  submitQuickSearch() {
    const q = this.quickQuery.trim();
    if (!q) return;
    this.router.navigate(['/search'], { queryParams: { q } });
  }
}
