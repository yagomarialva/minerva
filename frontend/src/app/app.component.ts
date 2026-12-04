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
          <a routerLink="/library" class="brand" aria-label="Início da Biblioteca Kindle">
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
