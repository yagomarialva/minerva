package downloader

import (
	"archive/zip"
	"encoding/xml"
	"fmt"
	"html"
	"io"
	"log"
	"net/http"
	"net/url"
	"os"
	"path"
	"path/filepath"
	"regexp"
	"strings"
	"time"

	"github.com/minerva/backend/covers"
	"github.com/minerva/backend/models"
	"github.com/minerva/backend/ws"
	"gorm.io/gorm"
)

const downloadUserAgent = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36"

type Downloader struct {
	db       *gorm.DB
	hub      *ws.Hub
	client   *http.Client
	booksDir string
}

func NewDownloader(db *gorm.DB, hub *ws.Hub) *Downloader {
	booksDir := os.Getenv("BOOKS_DIR")
	if booksDir == "" {
		booksDir = "/app/books"
	}
	if err := os.MkdirAll(booksDir, 0755); err != nil {
		log.Printf("Warning: could not create books dir %s: %v", booksDir, err)
	}

	return &Downloader{
		db:  db,
		hub: hub,
		client: &http.Client{
			Timeout: 5 * time.Minute,
		},
		booksDir: booksDir,
	}
}

// Start begins the background worker that monitors the queue
func (d *Downloader) Start() {
	for {
		var book models.Book
		// Find first Queued book
		if err := d.db.Where("status = ?", "Queued").First(&book).Error; err != nil {
			// No queued books, sleep and check again
			time.Sleep(3 * time.Second)
			continue
		}

		d.processDownload(&book)
	}
}

// ProcessOne processes a single book download synchronously (useful for testing).
func (d *Downloader) ProcessOne(book *models.Book) error {
	d.processDownload(book)
	if book.Status == "Error" {
		return fmt.Errorf("download failed for book %d (%s)", book.ID, book.Title)
	}
	return nil
}

func (d *Downloader) processDownload(book *models.Book) {
	log.Printf("Starting download for: %s (%s)", book.Title, book.DownloadURL)

	// Update status
	book.Status = "Downloading"
	d.db.Save(book)
	d.broadcastUpdate()

	err := d.downloadFile(book)
	if err != nil {
		log.Printf("Error downloading %d: %v", book.ID, err)
		book.Status = "Error"
		d.db.Save(book)
	} else {
		if strings.EqualFold(book.Extension, "EPUB") && book.FilePath != "" {
			if coverPath, coverErr := covers.ExtractEPUBCover(book.FilePath, d.booksDir, book.ID); coverErr == nil && coverPath != "" {
				book.CoverURL = fmt.Sprintf("/api/cover?id=%d", book.ID)
			}
		}
		log.Printf("Download completed: %s -> %s", book.Title, book.FilePath)
		book.Status = "Completed"
		d.db.Save(book)
	}
	d.broadcastUpdate()
}

func (d *Downloader) downloadFile(book *models.Book) error {
	if strings.Contains(book.DownloadURL, "elivros.info") || strings.Contains(book.DownloadURL, "asdocs.net") {
		return d.downloadElivros(book)
	}
	return d.downloadLibgen(book)
}

func (d *Downloader) httpGet(targetURL string) (*http.Response, error) {
	req, err := http.NewRequest(http.MethodGet, targetURL, nil)
	if err != nil {
		return nil, err
	}
	req.Header.Set("User-Agent", downloadUserAgent)
	req.Header.Set("Accept", "*/*")
	return d.client.Do(req)
}

func (d *Downloader) httpGetBytes(targetURL string) ([]byte, error) {
	resp, err := d.httpGet(targetURL)
	if err != nil {
		return nil, err
	}
	defer resp.Body.Close()

	if resp.StatusCode != http.StatusOK {
		return nil, fmt.Errorf("HTTP %d from %s", resp.StatusCode, targetURL)
	}
	return io.ReadAll(resp.Body)
}

func (d *Downloader) downloadLibgen(book *models.Book) error {
	directURL := book.DownloadURL

	// If it's a LibGen ads.php mirror page, resolve get.php
	if strings.Contains(book.DownloadURL, "ads.php") {
		bodyBytes, err := d.httpGetBytes(book.DownloadURL)
		if err != nil {
			return fmt.Errorf("failed to fetch mirror page: %w", err)
		}
		pageHTML := string(bodyBytes)

		re := regexp.MustCompile(`href="(get\.php\?[^"]+)"`)
		matches := re.FindStringSubmatch(pageHTML)
		if len(matches) < 2 {
			return fmt.Errorf("could not find get.php link in mirror page")
		}
		directURL = "https://libgen.li/" + html.UnescapeString(matches[1])
	}

	fileResp, err := d.httpGet(directURL)
	if err != nil {
		return err
	}
	defer fileResp.Body.Close()

	if fileResp.StatusCode != http.StatusOK {
		return fmt.Errorf("failed to download file, status code: %d", fileResp.StatusCode)
	}

	contentType := strings.ToLower(fileResp.Header.Get("Content-Type"))
	if strings.Contains(contentType, "text/html") {
		return fmt.Errorf("unexpected HTML response instead of book file from %s", directURL)
	}

	ext := strings.ToLower(book.Extension)
	if ext == "" {
		ext = "epub"
	}
	filePath := d.buildFilePath(book, ext)

	out, err := os.Create(filePath)
	if err != nil {
		return err
	}
	defer out.Close()

	buffer := make([]byte, 32*1024)
	var downloaded int64
	totalSize := fileResp.ContentLength
	if totalSize <= 0 {
		totalSize = 5 * 1024 * 1024
	}

	for {
		n, readErr := fileResp.Body.Read(buffer)
		if n > 0 {
			if _, writeErr := out.Write(buffer[:n]); writeErr != nil {
				return writeErr
			}
			downloaded += int64(n)

			percent := int((float64(downloaded) / float64(totalSize)) * 100)
			if percent > 100 {
				percent = 100
			}
			d.broadcastProgress(book.ID, percent)
		}
		if readErr == io.EOF {
			break
		}
		if readErr != nil {
			return readErr
		}
	}

	book.FilePath = filePath
	book.FileSize = downloaded
	if book.FilesizeStr == "" {
		book.FilesizeStr = formatBytes(downloaded)
	}
	return nil
}

// --- eLivros / ASDocs EPUB reconstruction ---

type epubContainer struct {
	Rootfiles []struct {
		FullPath string `xml:"full-path,attr"`
	} `xml:"rootfiles>rootfile"`
}

type opfPackage struct {
	Manifest struct {
		Items []struct {
			ID        string `xml:"id,attr"`
			Href      string `xml:"href,attr"`
			MediaType string `xml:"media-type,attr"`
		} `xml:"item"`
	} `xml:"manifest"`
}

func (d *Downloader) downloadElivros(book *models.Book) error {
	asdocsID, err := d.resolveAsdocsID(book.DownloadURL)
	if err != nil {
		return err
	}

	viewerBase := fmt.Sprintf("https://asdocs.net/viewer/%s/", asdocsID)

	// 1. Fetch META-INF/container.xml
	containerBytes, err := d.httpGetBytes(viewerBase + "META-INF/container.xml")
	if err != nil {
		return fmt.Errorf("failed to fetch container.xml from %s: %w", viewerBase, err)
	}

	var container epubContainer
	if err := xml.Unmarshal(containerBytes, &container); err != nil {
		return fmt.Errorf("failed to parse container.xml: %w", err)
	}
	if len(container.Rootfiles) == 0 || container.Rootfiles[0].FullPath == "" {
		return fmt.Errorf("no rootfile found in container.xml")
	}

	opfPath := strings.TrimPrefix(container.Rootfiles[0].FullPath, "/")
	opfDir := path.Dir(opfPath)
	if opfDir == "." {
		opfDir = ""
	}

	// 2. Fetch OPF package file
	opfBytes, err := d.httpGetBytes(viewerBase + escapePathSegments(opfPath))
	if err != nil {
		return fmt.Errorf("failed to fetch OPF (%s): %w", opfPath, err)
	}

	var pkg opfPackage
	if err := xml.Unmarshal(opfBytes, &pkg); err != nil {
		return fmt.Errorf("failed to parse OPF (%s): %w", opfPath, err)
	}

	// 3. Assemble EPUB zip archive
	filePath := d.buildFilePath(book, "epub")
	outFile, err := os.Create(filePath)
	if err != nil {
		return err
	}
	defer outFile.Close()

	zw := zip.NewWriter(outFile)

	// Per EPUB spec, mimetype MUST be the first entry and stored uncompressed
	mimeHeader := &zip.FileHeader{
		Name:   "mimetype",
		Method: zip.Store,
	}
	mw, err := zw.CreateHeader(mimeHeader)
	if err != nil {
		zw.Close()
		return err
	}
	if _, err := mw.Write([]byte("application/epub+zip")); err != nil {
		zw.Close()
		return err
	}

	if err := writeZipEntry(zw, "META-INF/container.xml", containerBytes); err != nil {
		zw.Close()
		return err
	}
	if err := writeZipEntry(zw, opfPath, opfBytes); err != nil {
		zw.Close()
		return err
	}

	// Deduplicate manifest items and download each one
	seen := map[string]bool{
		"mimetype":               true,
		"META-INF/container.xml": true,
		opfPath:                  true,
	}

	totalItems := len(pkg.Manifest.Items)
	if totalItems == 0 {
		totalItems = 1
	}

	for i, item := range pkg.Manifest.Items {
		rawHref := strings.SplitN(item.Href, "#", 2)[0]
		if rawHref == "" {
			continue
		}
		decodedHref, err := url.PathUnescape(rawHref)
		if err != nil {
			decodedHref = rawHref
		}

		zipEntryPath := path.Clean(path.Join(opfDir, decodedHref))
		zipEntryPath = strings.TrimPrefix(zipEntryPath, "/")
		if zipEntryPath == "." || strings.HasPrefix(zipEntryPath, "..") || seen[zipEntryPath] {
			continue
		}
		seen[zipEntryPath] = true

		itemURL := viewerBase + escapePathSegments(zipEntryPath)
		data, err := d.httpGetBytes(itemURL)
		if err != nil {
			log.Printf("Warning: skipping missing EPUB asset %s: %v", itemURL, err)
			continue
		}

		if err := writeZipEntry(zw, zipEntryPath, data); err != nil {
			zw.Close()
			return err
		}

		percent := ((i + 1) * 100) / totalItems
		if percent > 100 {
			percent = 100
		}
		d.broadcastProgress(book.ID, percent)
	}

	if err := zw.Close(); err != nil {
		return err
	}

	stat, err := os.Stat(filePath)
	if err != nil {
		return err
	}

	book.Extension = "EPUB"
	book.Format = "EPUB"
	book.FilePath = filePath
	book.FileSize = stat.Size()
	book.FilesizeStr = formatBytes(stat.Size())
	return nil
}

func (d *Downloader) resolveAsdocsID(downloadURL string) (string, error) {
	if strings.Contains(downloadURL, "asdocs.net/") {
		re := regexp.MustCompile(`asdocs\.net/([A-Za-z0-9]+)`)
		if m := re.FindStringSubmatch(downloadURL); len(m) >= 2 {
			return m[1], nil
		}
	}

	pageBytes, err := d.httpGetBytes(downloadURL)
	if err != nil {
		return "", fmt.Errorf("failed to fetch eLivros book page %s: %w", downloadURL, err)
	}
	pageHTML := string(pageBytes)

	// Prefer ~epubviewer link directly, fallback to li.epub link
	patterns := []string{
		`asdocs\.net/([A-Za-z0-9]+)~epubviewer`,
		`class="epub"[^>]*>\s*<a[^>]*href="https?://asdocs\.net/([A-Za-z0-9]+)"`,
		`href="https?://asdocs\.net/([A-Za-z0-9]+)"[^>]*data-ext="epub"`,
		`href="https?://asdocs\.net/([A-Za-z0-9]+)"`,
	}
	for _, pat := range patterns {
		re := regexp.MustCompile(pat)
		if m := re.FindStringSubmatch(pageHTML); len(m) >= 2 {
			return m[1], nil
		}
	}

	return "", fmt.Errorf("could not find asdocs.net download ID on %s", downloadURL)
}

func writeZipEntry(zw *zip.Writer, name string, data []byte) error {
	w, err := zw.Create(name)
	if err != nil {
		return err
	}
	_, err = w.Write(data)
	return err
}

func escapePathSegments(p string) string {
	parts := strings.Split(p, "/")
	for i, part := range parts {
		parts[i] = url.PathEscape(part)
	}
	return strings.Join(parts, "/")
}

func (d *Downloader) buildFilePath(book *models.Book, ext string) string {
	safeTitle := regexp.MustCompile(`[^a-zA-Z0-9]+`).ReplaceAllString(book.Title, "_")
	safeTitle = strings.Trim(safeTitle, "_")
	if safeTitle == "" {
		safeTitle = "book"
	}
	if len(safeTitle) > 80 {
		safeTitle = safeTitle[:80]
	}
	fileName := fmt.Sprintf("%d_%s.%s", book.ID, safeTitle, strings.ToLower(ext))
	return filepath.Join(d.booksDir, fileName)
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

func (d *Downloader) broadcastProgress(bookID uint, percent int) {
	if d.hub == nil {
		return
	}
	select {
	case d.hub.Broadcast <- ws.Message{
		Type: "PROGRESS",
		Payload: map[string]interface{}{
			"id":      bookID,
			"percent": percent,
		},
	}:
	default:
	}
}

func (d *Downloader) broadcastUpdate() {
	if d.hub == nil {
		return
	}
	select {
	case d.hub.Broadcast <- ws.Message{
		Type:    "UPDATE_QUEUE",
		Payload: map[string]string{"status": "refresh"},
	}:
	default:
	}
}
