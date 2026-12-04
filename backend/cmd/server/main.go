package main

import (
	"encoding/json"
	"fmt"
	"io"
	"log"
	"net/http"
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"strconv"
	"strings"

	"github.com/minerva/backend/covers"
	"github.com/minerva/backend/downloader"
	"github.com/minerva/backend/kindle"
	"github.com/minerva/backend/models"
	"github.com/minerva/backend/scraper"
	"github.com/minerva/backend/ws"
	"github.com/glebarez/sqlite"
	"gorm.io/gorm"
	"gorm.io/gorm/logger"
)

func main() {
	log.Println("Starting Minerva Backend...")

	// Database Setup
	dbPath := os.Getenv("DB_PATH")
	if dbPath == "" {
		dbPath = "minerva.db"
	}
	db, err := gorm.Open(sqlite.Open(dbPath), &gorm.Config{
		Logger: logger.Default.LogMode(logger.Error),
	})
	if err != nil {
		log.Fatalf("failed to connect database: %v", err)
	}

	// Migrate the schema
	err = db.AutoMigrate(&models.Book{}, &models.Settings{})
	if err != nil {
		log.Fatalf("failed to migrate database: %v", err)
	}

	// Init WebSocket Hub
	hub := ws.NewHub()
	go hub.Run()

	// Init Downloader & Kindle Sender
	dl := downloader.NewDownloader(db, hub)
	go dl.Start()
	kindleSender := kindle.NewSender(hub)

	booksDir := os.Getenv("BOOKS_DIR")
	if booksDir == "" {
		booksDir = "/app/books"
	}
	_ = os.MkdirAll(booksDir, 0755)

	// Backfill covers for existing EPUBs in the library
	go backfillCovers(db, booksDir, hub)

	// Seed default Kindle settings from environment variables if not present
	var seeded models.Settings
	db.Attrs(defaultSettingsFromEnv()).FirstOrCreate(&seeded, models.Settings{ID: 1})

	// Setup HTTP Routes
	http.HandleFunc("/ws/", func(w http.ResponseWriter, r *http.Request) {
		hub.ServeWS(w, r)
	})

	http.HandleFunc("/api/health", func(w http.ResponseWriter, r *http.Request) {
		w.WriteHeader(http.StatusOK)
		w.Write([]byte("OK"))
	})

	http.HandleFunc("/api/search", func(w http.ResponseWriter, r *http.Request) {
		query := r.URL.Query().Get("q")
		if query == "" {
			http.Error(w, "Query parameter 'q' is required", http.StatusBadRequest)
			return
		}

		// Initialize scraper
		engine := scraper.NewSearchEngine()
		
		// For now, only search direct downloads (Anna's Archive etc)
		results, err := engine.SearchDirectDownloads(r.Context(), query)
		if err != nil {
			log.Printf("Search error: %v", err)
			http.Error(w, "Error executing search", http.StatusInternalServerError)
			return
		}

		if results == nil {
			results = []models.Book{}
		}

		w.Header().Set("Content-Type", "application/json")
		if err := json.NewEncoder(w).Encode(results); err != nil {
			log.Printf("JSON encode error: %v", err)
		}
	})

	http.HandleFunc("/api/library", func(w http.ResponseWriter, r *http.Request) {
		var books []models.Book
		db.Where("status = ?", "Completed").Order("id desc").Find(&books)
		w.Header().Set("Content-Type", "application/json")
		json.NewEncoder(w).Encode(books)
	})

	http.HandleFunc("/api/cover", func(w http.ResponseWriter, r *http.Request) {
		idStr := r.URL.Query().Get("id")
		if idStr == "" {
			http.Error(w, "ID is required", http.StatusBadRequest)
			return
		}
		var book models.Book
		if err := db.First(&book, idStr).Error; err != nil {
			http.NotFound(w, r)
			return
		}
		coverPath := covers.FindCoverFile(booksDir, book.ID)
		if coverPath == "" && strings.EqualFold(book.Extension, "EPUB") && book.FilePath != "" {
			if extracted, err := covers.ExtractEPUBCover(book.FilePath, booksDir, book.ID); err == nil && extracted != "" {
				coverPath = extracted
			}
		}
		if coverPath == "" {
			http.NotFound(w, r)
			return
		}
		w.Header().Set("Cache-Control", "public, max-age=86400")
		http.ServeFile(w, r, coverPath)
	})

	http.HandleFunc("/api/books", func(w http.ResponseWriter, r *http.Request) {
		switch r.Method {
		case http.MethodGet:
			id := r.URL.Query().Get("id")
			if id != "" {
				var book models.Book
				if err := db.First(&book, id).Error; err != nil {
					writeJSONError(w, "Livro não encontrado", http.StatusNotFound)
					return
				}
				w.Header().Set("Content-Type", "application/json")
				json.NewEncoder(w).Encode(book)
				return
			}
			var books []models.Book
			db.Where("status = ?", "Completed").Order("id desc").Find(&books)
			w.Header().Set("Content-Type", "application/json")
			json.NewEncoder(w).Encode(books)

		case http.MethodPost:
			if err := r.ParseMultipartForm(128 << 20); err != nil {
				writeJSONError(w, "Erro ao processar upload: "+err.Error(), http.StatusBadRequest)
				return
			}
			file, header, err := r.FormFile("file")
			if err != nil {
				writeJSONError(w, "Arquivo do livro é obrigatório", http.StatusBadRequest)
				return
			}
			defer file.Close()

			ext := strings.ToUpper(strings.TrimPrefix(filepath.Ext(header.Filename), "."))
			if ext == "" {
				ext = "EPUB"
			}
			title := strings.TrimSpace(r.FormValue("title"))
			if title == "" {
				title = strings.TrimSuffix(header.Filename, filepath.Ext(header.Filename))
			}
			author := strings.TrimSpace(r.FormValue("author"))
			language := strings.TrimSpace(r.FormValue("language"))
			if language == "" {
				language = "Português"
			}

			book := models.Book{
				Title:       title,
				Author:      author,
				Extension:   ext,
				Format:      ext,
				Language:    language,
				Description: strings.TrimSpace(r.FormValue("description")),
				Status:      "Completed",
			}
			if err := db.Create(&book).Error; err != nil {
				writeJSONError(w, err.Error(), http.StatusInternalServerError)
				return
			}

			safeTitle := regexp.MustCompile(`[^a-zA-Z0-9]+`).ReplaceAllString(book.Title, "_")
			safeTitle = strings.Trim(safeTitle, "_")
			if safeTitle == "" {
				safeTitle = "book"
			}
			filePath := filepath.Join(booksDir, fmt.Sprintf("%d_%s.%s", book.ID, safeTitle, strings.ToLower(ext)))
			out, err := os.Create(filePath)
			if err != nil {
				db.Unscoped().Delete(&book)
				writeJSONError(w, "Erro ao salvar arquivo: "+err.Error(), http.StatusInternalServerError)
				return
			}
			written, copyErr := io.Copy(out, file)
			out.Close()
			if copyErr != nil {
				_ = os.Remove(filePath)
				db.Unscoped().Delete(&book)
				writeJSONError(w, "Erro ao gravar arquivo: "+copyErr.Error(), http.StatusInternalServerError)
				return
			}

			book.FilePath = filePath
			book.FileSize = written
			book.FilesizeStr = formatBytes(written)

			// Optional uploaded cover image
			if coverFile, coverHeader, coverErr := r.FormFile("cover"); coverErr == nil {
				defer coverFile.Close()
				if savedCover, err := saveUploadedCover(booksDir, book.ID, coverHeader.Filename, coverFile); err == nil && savedCover != "" {
					book.CoverURL = fmt.Sprintf("/api/cover?id=%d&v=%d", book.ID, os.Getpid())
				}
			} else if strings.EqualFold(ext, "EPUB") {
				if extracted, err := covers.ExtractEPUBCover(filePath, booksDir, book.ID); err == nil && extracted != "" {
					book.CoverURL = fmt.Sprintf("/api/cover?id=%d", book.ID)
				}
			}

			db.Save(&book)
			broadcastQueueRefresh(hub)

			w.Header().Set("Content-Type", "application/json")
			w.WriteHeader(http.StatusCreated)
			json.NewEncoder(w).Encode(book)

		case http.MethodPut, http.MethodPatch:
			id := r.URL.Query().Get("id")
			if id == "" {
				writeJSONError(w, "ID do livro é obrigatório", http.StatusBadRequest)
				return
			}
			var book models.Book
			if err := db.First(&book, id).Error; err != nil {
				writeJSONError(w, "Livro não encontrado", http.StatusNotFound)
				return
			}

			ct := r.Header.Get("Content-Type")
			if strings.HasPrefix(ct, "multipart/form-data") {
				if err := r.ParseMultipartForm(16 << 20); err != nil {
					writeJSONError(w, "Erro ao processar formulário: "+err.Error(), http.StatusBadRequest)
					return
				}
				if v := strings.TrimSpace(r.FormValue("title")); v != "" {
					book.Title = v
				}
				book.Author = strings.TrimSpace(r.FormValue("author"))
				if v := strings.TrimSpace(r.FormValue("language")); v != "" {
					book.Language = v
				}
				book.Description = strings.TrimSpace(r.FormValue("description"))
				if coverURL := strings.TrimSpace(r.FormValue("coverUrl")); coverURL != "" {
					book.CoverURL = coverURL
				}
				if coverFile, coverHeader, coverErr := r.FormFile("cover"); coverErr == nil {
					defer coverFile.Close()
					if savedCover, err := saveUploadedCover(booksDir, book.ID, coverHeader.Filename, coverFile); err == nil && savedCover != "" {
						book.CoverURL = fmt.Sprintf("/api/cover?id=%d&t=%d", book.ID, book.UpdatedAt.Unix()+1)
					}
				}
			} else {
				var payload struct {
					Title       *string `json:"title"`
					Author      *string `json:"author"`
					Language    *string `json:"language"`
					Description *string `json:"description"`
					CoverURL    *string `json:"coverUrl"`
				}
				if err := json.NewDecoder(r.Body).Decode(&payload); err != nil {
					writeJSONError(w, err.Error(), http.StatusBadRequest)
					return
				}
				if payload.Title != nil && strings.TrimSpace(*payload.Title) != "" {
					book.Title = strings.TrimSpace(*payload.Title)
				}
				if payload.Author != nil {
					book.Author = strings.TrimSpace(*payload.Author)
				}
				if payload.Language != nil {
					book.Language = strings.TrimSpace(*payload.Language)
				}
				if payload.Description != nil {
					book.Description = strings.TrimSpace(*payload.Description)
				}
				if payload.CoverURL != nil {
					book.CoverURL = strings.TrimSpace(*payload.CoverURL)
				}
			}

			if err := db.Save(&book).Error; err != nil {
				writeJSONError(w, err.Error(), http.StatusInternalServerError)
				return
			}
			broadcastQueueRefresh(hub)
			w.Header().Set("Content-Type", "application/json")
			json.NewEncoder(w).Encode(book)

		case http.MethodDelete:
			id := r.URL.Query().Get("id")
			if id == "" {
				writeJSONError(w, "ID do livro é obrigatório", http.StatusBadRequest)
				return
			}
			var book models.Book
			if err := db.First(&book, id).Error; err != nil {
				writeJSONError(w, "Livro não encontrado", http.StatusNotFound)
				return
			}
			if book.FilePath != "" {
				_ = os.Remove(book.FilePath)
			}
			covers.RemoveCoverFiles(booksDir, book.ID)
			if err := db.Unscoped().Delete(&book).Error; err != nil {
				writeJSONError(w, err.Error(), http.StatusInternalServerError)
				return
			}
			broadcastQueueRefresh(hub)
			w.Header().Set("Content-Type", "application/json")
			json.NewEncoder(w).Encode(map[string]string{"status": "deleted"})

		default:
			http.Error(w, "Method not allowed", http.StatusMethodNotAllowed)
		}
	})

	http.HandleFunc("/api/queue", func(w http.ResponseWriter, r *http.Request) {
		var books []models.Book
		db.Where("status IN ?", []string{"Queued", "Downloading", "Error"}).Find(&books)
		w.Header().Set("Content-Type", "application/json")
		json.NewEncoder(w).Encode(books)
	})

	http.HandleFunc("/api/download", func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodPost {
			http.Error(w, "Method not allowed", http.StatusMethodNotAllowed)
			return
		}
		var book models.Book
		if err := json.NewDecoder(r.Body).Decode(&book); err != nil {
			http.Error(w, err.Error(), http.StatusBadRequest)
			return
		}
		book.Status = "Queued"
		if err := db.Create(&book).Error; err != nil {
			http.Error(w, err.Error(), http.StatusInternalServerError)
			return
		}
		
		// Broadcast update
		hub.Broadcast <- ws.Message{
			Type: "UPDATE_QUEUE",
			Payload: map[string]string{"status": "refresh"},
		}

		w.Header().Set("Content-Type", "application/json")
		json.NewEncoder(w).Encode(book)
	})

	http.HandleFunc("/api/download-file", func(w http.ResponseWriter, r *http.Request) {
		id := r.URL.Query().Get("id")
		if id == "" {
			http.Error(w, "ID is required", http.StatusBadRequest)
			return
		}

		var book models.Book
		if err := db.First(&book, id).Error; err != nil {
			http.Error(w, "Book not found", http.StatusNotFound)
			return
		}

		if book.FilePath == "" {
			http.Error(w, "File not available", http.StatusNotFound)
			return
		}

		w.Header().Set("Content-Disposition", "attachment; filename="+filepath.Base(book.FilePath))
		w.Header().Set("Content-Type", "application/octet-stream")
		http.ServeFile(w, r, book.FilePath)
	})

	http.HandleFunc("/api/convert", func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodPost {
			http.Error(w, "Method not allowed", http.StatusMethodNotAllowed)
			return
		}
		id := r.URL.Query().Get("id")
		if id == "" {
			http.Error(w, "ID is required", http.StatusBadRequest)
			return
		}

		var book models.Book
		if err := db.First(&book, id).Error; err != nil {
			http.Error(w, "Book not found", http.StatusNotFound)
			return
		}

		if book.Extension == "EPUB" || book.FilePath == "" {
			http.Error(w, "Invalid file for conversion", http.StatusBadRequest)
			return
		}

		// Run in background
		go func(b models.Book) {
			oldPath := b.FilePath
			newPath := strings.TrimSuffix(oldPath, filepath.Ext(oldPath)) + ".epub"
			
			log.Printf("Converting %s to EPUB...", oldPath)
			cmd := exec.Command("ebook-convert", oldPath, newPath)
			if err := cmd.Run(); err != nil {
				log.Printf("Conversion failed for %d: %v", b.ID, err)
				return
			}
			
			// Success
			log.Printf("Conversion successful: %s", newPath)
			b.FilePath = newPath
			b.Extension = "EPUB"
			db.Save(&b)
			os.Remove(oldPath)

			// Tell frontend to refresh
			hub.Broadcast <- ws.Message{
				Type: "UPDATE_QUEUE",
				Payload: map[string]string{"status": "refresh"},
			}
		}(book)

		w.Header().Set("Content-Type", "application/json")
		json.NewEncoder(w).Encode(map[string]string{"status": "converting"})
	})

	http.HandleFunc("/api/send-kindle", func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodPost {
			http.Error(w, "Method not allowed", http.StatusMethodNotAllowed)
			return
		}
		id := r.URL.Query().Get("id")
		if id == "" {
			writeJSONError(w, "ID do livro é obrigatório", http.StatusBadRequest)
			return
		}

		var book models.Book
		if err := db.First(&book, id).Error; err != nil {
			writeJSONError(w, "Livro não encontrado", http.StatusNotFound)
			return
		}
		if book.FilePath == "" {
			writeJSONError(w, "Arquivo do livro não disponível para envio", http.StatusBadRequest)
			return
		}

		var settings models.Settings
		db.Attrs(defaultSettingsFromEnv()).FirstOrCreate(&settings, models.Settings{ID: 1})

		if settings.KindleEmail == "" {
			writeJSONError(w, "Email do Kindle não configurado", http.StatusBadRequest)
			return
		}
		if settings.SMTPServer == "" || settings.SMTPUser == "" {
			writeJSONError(w, "Configure o servidor e usuário SMTP nas configurações do Kindle antes de enviar", http.StatusBadRequest)
			return
		}

		if err := kindleSender.SendBookToKindle(&book, &settings); err != nil {
			writeJSONError(w, err.Error(), http.StatusInternalServerError)
			return
		}

		w.Header().Set("Content-Type", "application/json")
		json.NewEncoder(w).Encode(map[string]string{
			"status": "sent",
			"to":     settings.KindleEmail,
			"from":   settings.SMTPFromEmail,
		})
	})

	http.HandleFunc("/api/settings", func(w http.ResponseWriter, r *http.Request) {
		var settings models.Settings

		if r.Method == http.MethodGet {
			db.Attrs(defaultSettingsFromEnv()).FirstOrCreate(&settings, models.Settings{ID: 1})
			w.Header().Set("Content-Type", "application/json")
			json.NewEncoder(w).Encode(settings)
		} else if r.Method == http.MethodPost {
			var existing models.Settings
			db.First(&existing, 1)

			if err := json.NewDecoder(r.Body).Decode(&settings); err != nil {
				http.Error(w, err.Error(), http.StatusBadRequest)
				return
			}
			settings.ID = 1 // Ensure single row
			if settings.SMTPPassword == "" && existing.SMTPPassword != "" {
				settings.SMTPPassword = existing.SMTPPassword
			}
			if settings.SMTPPort == 0 {
				settings.SMTPPort = 587
			}
			if settings.MaxConcurrency == 0 {
				settings.MaxConcurrency = 3
			}
			db.Save(&settings)
			w.Header().Set("Content-Type", "application/json")
			json.NewEncoder(w).Encode(settings)
		} else {
			http.Error(w, "Method not allowed", http.StatusMethodNotAllowed)
		}
	})

	port := os.Getenv("PORT")
	if port == "" {
		port = "8080"
	}

	log.Printf("Server listening on port %s", port)
	if err := http.ListenAndServe(":"+port, nil); err != nil {
		log.Fatal("ListenAndServe: ", err)
	}
}

func defaultSettingsFromEnv() models.Settings {
	port := 587
	if p, err := strconv.Atoi(os.Getenv("SMTP_PORT")); err == nil && p > 0 {
		port = p
	}
	return models.Settings{
		KindleEmail:    os.Getenv("KINDLE_EMAIL"),
		SMTPServer:     os.Getenv("SMTP_SERVER"),
		SMTPPort:       port,
		SMTPUser:       os.Getenv("SMTP_USER"),
		SMTPPassword:   os.Getenv("SMTP_PASSWORD"),
		SMTPFromEmail:  os.Getenv("SMTP_FROM_EMAIL"),
		MaxConcurrency: 3,
	}
}

func writeJSONError(w http.ResponseWriter, msg string, status int) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	json.NewEncoder(w).Encode(map[string]string{"error": msg})
}

func broadcastQueueRefresh(hub *ws.Hub) {
	if hub == nil {
		return
	}
	select {
	case hub.Broadcast <- ws.Message{
		Type:    "UPDATE_QUEUE",
		Payload: map[string]string{"status": "refresh"},
	}:
	default:
	}
}

func backfillCovers(db *gorm.DB, booksDir string, hub *ws.Hub) {
	var books []models.Book
	db.Where("status = ? AND (cover_url IS NULL OR cover_url = '')", "Completed").Find(&books)
	updated := 0
	for i := range books {
		b := &books[i]
		if !strings.EqualFold(b.Extension, "EPUB") || b.FilePath == "" {
			continue
		}
		if coverPath, err := covers.ExtractEPUBCover(b.FilePath, booksDir, b.ID); err == nil && coverPath != "" {
			b.CoverURL = fmt.Sprintf("/api/cover?id=%d", b.ID)
			db.Save(b)
			updated++
			log.Printf("Extracted cover for existing book %d (%s)", b.ID, b.Title)
		}
	}
	if updated > 0 {
		broadcastQueueRefresh(hub)
	}
}

func saveUploadedCover(booksDir string, bookID uint, filename string, r io.Reader) (string, error) {
	ext := strings.ToLower(filepath.Ext(filename))
	if ext == "" {
		ext = ".jpg"
	}
	coversDir := filepath.Join(booksDir, "covers")
	if err := os.MkdirAll(coversDir, 0755); err != nil {
		return "", err
	}
	covers.RemoveCoverFiles(booksDir, bookID)
	outPath := filepath.Join(coversDir, fmt.Sprintf("%d%s", bookID, ext))
	out, err := os.Create(outPath)
	if err != nil {
		return "", err
	}
	defer out.Close()
	if _, err := io.Copy(out, r); err != nil {
		return "", err
	}
	return outPath, nil
}

func formatBytes(b int64) string {
	const unit = 1024
	if b < unit {
		return fmt.Sprintf("%d B", b)
	}
	div, exp := int64(unit), 0
	for n := b / unit; n >= unit; n /= unit {
		div *= unit
		exp++
	}
	return fmt.Sprintf("%.1f %cB", float64(b)/float64(div), "KMGTPE"[exp])
}
