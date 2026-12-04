package main

import (
	"encoding/json"
	"log"
	"net/http"
	"os"
	"os/exec"
	"path/filepath"
	"strings"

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

	// Seed default Kindle settings if not present
	defaultSettings := models.Settings{
		ID:             1,
		KindleEmail:    "yago.marialva_dbb9c6@kindle.com",
		SMTPFromEmail:  "arthas_52538dec@euploading.com",
		SMTPPort:       587,
		MaxConcurrency: 3,
	}
	db.FirstOrCreate(&defaultSettings, models.Settings{ID: 1})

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
		db.Where("status = ?", "Completed").Find(&books)
		w.Header().Set("Content-Type", "application/json")
		json.NewEncoder(w).Encode(books)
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
		db.FirstOrCreate(&settings, models.Settings{
			ID:             1,
			KindleEmail:    "yago.marialva_dbb9c6@kindle.com",
			SMTPFromEmail:  "arthas_52538dec@euploading.com",
			SMTPPort:       587,
			MaxConcurrency: 3,
		})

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
			db.FirstOrCreate(&settings, models.Settings{
				ID:             1,
				KindleEmail:    "yago.marialva_dbb9c6@kindle.com",
				SMTPFromEmail:  "arthas_52538dec@euploading.com",
				SMTPPort:       587,
				MaxConcurrency: 3,
			})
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

func writeJSONError(w http.ResponseWriter, msg string, status int) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	json.NewEncoder(w).Encode(map[string]string{"error": msg})
}
