package main_test

import (
	"archive/zip"
	"context"
	"io"
	"os"
	"strings"
	"testing"
	"time"

	"github.com/glebarez/sqlite"
	"github.com/minerva/backend/downloader"
	"github.com/minerva/backend/models"
	"github.com/minerva/backend/scraper"
	"gorm.io/gorm"
	"gorm.io/gorm/logger"
)

func TestSearchAndDownloadE2E(t *testing.T) {
	tmpDir := t.TempDir()
	t.Setenv("BOOKS_DIR", tmpDir)

	dbPath := tmpDir + "/test.db"
	db, err := gorm.Open(sqlite.Open(dbPath), &gorm.Config{
		Logger: logger.Default.LogMode(logger.Error),
	})
	if err != nil {
		t.Fatalf("failed to open test db: %v", err)
	}
	if err := db.AutoMigrate(&models.Book{}, &models.Settings{}); err != nil {
		t.Fatalf("failed to migrate test db: %v", err)
	}

	ctx, cancel := context.WithTimeout(context.Background(), 45*time.Second)
	defer cancel()

	engine := scraper.NewSearchEngine()
	results, err := engine.SearchDirectDownloads(ctx, "dom casmurro")
	if err != nil {
		t.Fatalf("SearchDirectDownloads failed: %v", err)
	}
	if len(results) == 0 {
		t.Fatalf("expected non-empty search results")
	}

	var elivrosBook, libgenBook *models.Book
	for i := range results {
		b := &results[i]
		if elivrosBook == nil && strings.Contains(b.DownloadURL, "elivros.info") {
			elivrosBook = b
		}
		if libgenBook == nil && strings.Contains(b.DownloadURL, "libgen.li") {
			libgenBook = b
		}
	}

	if elivrosBook == nil {
		t.Fatalf("expected at least one result from elivros.info, got %d total results", len(results))
	}
	if libgenBook == nil {
		t.Fatalf("expected at least one result from libgen.li, got %d total results", len(results))
	}

	t.Logf("eLivros match: %s (%s)", elivrosBook.Title, elivrosBook.DownloadURL)
	t.Logf("LibGen match: %s [%s] (%s)", libgenBook.Title, libgenBook.Extension, libgenBook.DownloadURL)

	dl := downloader.NewDownloader(db, nil)

	// 1. Test eLivros download & EPUB assembly
	elivrosBook.Status = "Queued"
	if err := db.Create(elivrosBook).Error; err != nil {
		t.Fatalf("failed to insert elivros book: %v", err)
	}
	if err := dl.ProcessOne(elivrosBook); err != nil {
		t.Fatalf("eLivros download failed: %v", err)
	}
	if elivrosBook.Status != "Completed" {
		t.Fatalf("expected Completed status for eLivros book, got %s", elivrosBook.Status)
	}
	verifyValidEPUB(t, elivrosBook.FilePath)
	t.Logf("eLivros EPUB verified: %s (%d bytes)", elivrosBook.FilePath, elivrosBook.FileSize)

	// 2. Test LibGen download
	libgenBook.Status = "Queued"
	if err := db.Create(libgenBook).Error; err != nil {
		t.Fatalf("failed to insert libgen book: %v", err)
	}
	if err := dl.ProcessOne(libgenBook); err != nil {
		t.Fatalf("LibGen download failed: %v", err)
	}
	if libgenBook.Status != "Completed" {
		t.Fatalf("expected Completed status for LibGen book, got %s", libgenBook.Status)
	}
	info, err := os.Stat(libgenBook.FilePath)
	if err != nil || info.Size() < 1024 {
		t.Fatalf("LibGen file invalid: err=%v size=%v", err, info)
	}
	t.Logf("LibGen file verified: %s (%d bytes)", libgenBook.FilePath, info.Size())
}

func verifyValidEPUB(t *testing.T, filePath string) {
	t.Helper()
	r, err := zip.OpenReader(filePath)
	if err != nil {
		t.Fatalf("failed to open EPUB as zip (%s): %v", filePath, err)
	}
	defer r.Close()

	if len(r.File) < 3 {
		t.Fatalf("EPUB has too few entries: %d", len(r.File))
	}
	if r.File[0].Name != "mimetype" {
		t.Fatalf("expected first zip entry to be 'mimetype', got %q", r.File[0].Name)
	}

	rc, err := r.File[0].Open()
	if err != nil {
		t.Fatalf("failed to open mimetype: %v", err)
	}
	mimeBytes, _ := io.ReadAll(rc)
	rc.Close()
	if string(mimeBytes) != "application/epub+zip" {
		t.Fatalf("unexpected mimetype content: %q", string(mimeBytes))
	}

	hasContainer := false
	for _, f := range r.File {
		if f.Name == "META-INF/container.xml" {
			hasContainer = true
			break
		}
	}
	if !hasContainer {
		t.Fatalf("EPUB missing META-INF/container.xml")
	}
}
