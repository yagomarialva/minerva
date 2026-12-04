package scraper

import (
	"context"
	"fmt"
	"io"
	"log"
	"net/http"
	"net/url"
	"strings"
	"sync"
	"time"

	"github.com/minerva/backend/models"
	"golang.org/x/net/html"
)

const defaultUserAgent = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36"

// SearchEngine represents the web scraper to find direct downloads
type SearchEngine struct {
	client *http.Client
}

func NewSearchEngine() *SearchEngine {
	return &SearchEngine{
		client: &http.Client{
			Timeout: 25 * time.Second,
		},
	}
}

func (s *SearchEngine) fetchHTML(ctx context.Context, targetURL string) (*html.Node, error) {
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, targetURL, nil)
	if err != nil {
		return nil, err
	}
	req.Header.Set("User-Agent", defaultUserAgent)
	req.Header.Set("Accept", "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8")
	req.Header.Set("Accept-Language", "pt-BR,pt;q=0.9,en-US;q=0.8,en;q=0.7")

	resp, err := s.client.Do(req)
	if err != nil {
		return nil, err
	}
	defer resp.Body.Close()

	if resp.StatusCode != http.StatusOK {
		return nil, fmt.Errorf("unexpected status %d from %s", resp.StatusCode, targetURL)
	}

	body, err := io.ReadAll(io.LimitReader(resp.Body, 5*1024*1024))
	if err != nil {
		return nil, err
	}

	return html.Parse(strings.NewReader(string(body)))
}

// SearchDirectDownloads searches both eLivros (elivros.info) and LibGen (libgen.li) concurrently.
func (s *SearchEngine) SearchDirectDownloads(ctx context.Context, query string) ([]models.Book, error) {
	var (
		wg          sync.WaitGroup
		elivrosRes  []models.Book
		libgenRes   []models.Book
		elivrosErr  error
		libgenErr   error
	)

	wg.Add(2)
	go func() {
		defer wg.Done()
		elivrosRes, elivrosErr = s.searchElivros(ctx, query)
		if elivrosErr != nil {
			log.Printf("eLivros search error: %v", elivrosErr)
		} else {
			log.Printf("eLivros returned %d results for %q", len(elivrosRes), query)
		}
	}()

	go func() {
		defer wg.Done()
		libgenRes, libgenErr = s.searchLibgen(ctx, query)
		if libgenErr != nil {
			log.Printf("LibGen search error: %v", libgenErr)
		} else {
			log.Printf("LibGen returned %d results for %q", len(libgenRes), query)
		}
	}()

	wg.Wait()

	if elivrosErr != nil && libgenErr != nil {
		return nil, fmt.Errorf("all search sources failed: elivros=(%v), libgen=(%v)", elivrosErr, libgenErr)
	}

	results := make([]models.Book, 0, len(elivrosRes)+len(libgenRes))
	// Interleave results so both sources appear near the top
	maxLen := len(elivrosRes)
	if len(libgenRes) > maxLen {
		maxLen = len(libgenRes)
	}
	for i := 0; i < maxLen; i++ {
		if i < len(elivrosRes) {
			results = append(results, elivrosRes[i])
		}
		if i < len(libgenRes) {
			results = append(results, libgenRes[i])
		}
	}

	return results, nil
}

func (s *SearchEngine) searchElivros(ctx context.Context, query string) ([]models.Book, error) {
	searchURL := fmt.Sprintf("https://elivros.info/Search?q=%s", url.QueryEscape(query))
	log.Printf("Searching eLivros: %s", searchURL)

	doc, err := s.fetchHTML(ctx, searchURL)
	if err != nil {
		return nil, err
	}

	var results []models.Book
	seen := make(map[string]bool)

	var walk func(*html.Node)
	walk = func(n *html.Node) {
		if n.Type == html.ElementNode && n.Data == "li" {
			bInfo := findFirstByClass(n, "div", "bInfo")
			if bInfo != nil {
				book := parseElivrosItem(n, bInfo)
				if book.Title != "" && book.DownloadURL != "" && !seen[book.DownloadURL] {
					seen[book.DownloadURL] = true
					results = append(results, book)
				}
				return
			}
		}
		for c := n.FirstChild; c != nil; c = c.NextSibling {
			walk(c)
		}
	}
	walk(doc)

	return results, nil
}

func parseElivrosItem(li, bInfo *html.Node) models.Book {
	var bookURL, coverURL, title, author string

	// Extract link to /livro/...
	for _, a := range findAllElements(li, "a") {
		href := getAttr(a, "href")
		if strings.Contains(href, "/livro/") {
			bookURL = normalizeURL("https://elivros.info", href)
			break
		}
	}

	// Extract cover image
	if img := findFirstElement(li, "img"); img != nil {
		src := getAttr(img, "src")
		if src != "" {
			coverURL = normalizeURL("https://elivros.info", src)
		}
	}

	// Extract title from div.onText strong
	if onText := findFirstByClass(bInfo, "div", "onText"); onText != nil {
		if strong := findFirstElement(onText, "strong"); strong != nil {
			title = cleanText(nodeText(strong))
		}
	}

	// Extract author from strong.autor
	if autorNode := findFirstByClass(bInfo, "strong", "autor"); autorNode != nil {
		author = cleanText(nodeText(autorNode))
	}

	return models.Book{
		Title:       title,
		Author:      author,
		CoverURL:    coverURL,
		Extension:   "EPUB",
		Format:      "EPUB",
		FilesizeStr: "eLivros",
		Language:    "Português",
		DownloadURL: bookURL,
		Status:      "Found",
	}
}

func (s *SearchEngine) searchLibgen(ctx context.Context, query string) ([]models.Book, error) {
	searchURL := fmt.Sprintf("https://libgen.li/index.php?req=%s", url.QueryEscape(query))
	log.Printf("Searching LibGen: %s", searchURL)

	doc, err := s.fetchHTML(ctx, searchURL)
	if err != nil {
		return nil, err
	}

	table := findByID(doc, "tablelibgen")
	if table == nil {
		return []models.Book{}, nil
	}

	allowedExt := map[string]bool{
		"PDF":  true,
		"EPUB": true,
		"CBR":  true,
		"CBZ":  true,
		"MOBI": true,
		"AZW3": true,
		"FB2":  true,
	}

	var results []models.Book
	for _, tr := range findAllElements(table, "tr") {
		tds := directChildren(tr, "td")
		if len(tds) < 9 {
			continue
		}

		// Title from td[0] -> a[href*="edition.php"]
		var title string
		for _, a := range findAllElements(tds[0], "a") {
			if strings.Contains(getAttr(a, "href"), "edition.php") {
				title = cleanText(nodeText(a))
				break
			}
		}
		if title == "" {
			continue
		}

		author := cleanText(nodeText(tds[1]))
		language := cleanText(nodeText(tds[4]))
		filesize := cleanText(nodeText(tds[6]))
		ext := strings.ToUpper(cleanText(nodeText(tds[7])))
		if !allowedExt[ext] {
			continue
		}

		// Mirror link from td[8] (prefer ads.php)
		var mirrorURL string
		for _, a := range findAllElements(tds[8], "a") {
			href := getAttr(a, "href")
			if strings.Contains(href, "ads.php") {
				mirrorURL = normalizeURL("https://libgen.li", href)
				break
			}
		}
		if mirrorURL == "" {
			if a := findFirstElement(tds[8], "a"); a != nil {
				mirrorURL = normalizeURL("https://libgen.li", getAttr(a, "href"))
			}
		}
		if mirrorURL == "" {
			continue
		}

		results = append(results, models.Book{
			Title:       title,
			Author:      author,
			Extension:   ext,
			Format:      ext,
			FilesizeStr: filesize,
			Language:    language,
			DownloadURL: mirrorURL,
			Status:      "Found",
		})
	}

	return results, nil
}

// --- HTML helper functions ---

func normalizeURL(base, raw string) string {
	raw = strings.TrimSpace(raw)
	if raw == "" {
		return ""
	}
	if strings.HasPrefix(raw, "//") {
		return "https:" + raw
	}
	if strings.HasPrefix(raw, "http://") || strings.HasPrefix(raw, "https://") {
		return raw
	}
	if strings.HasPrefix(raw, "/") {
		return strings.TrimRight(base, "/") + raw
	}
	return strings.TrimRight(base, "/") + "/" + raw
}

func getAttr(n *html.Node, key string) string {
	for _, a := range n.Attr {
		if a.Key == key {
			return a.Val
		}
	}
	return ""
}

func hasClass(n *html.Node, class string) bool {
	for _, c := range strings.Fields(getAttr(n, "class")) {
		if c == class {
			return true
		}
	}
	return false
}

func findByID(n *html.Node, id string) *html.Node {
	if n.Type == html.ElementNode && getAttr(n, "id") == id {
		return n
	}
	for c := n.FirstChild; c != nil; c = c.NextSibling {
		if found := findByID(c, id); found != nil {
			return found
		}
	}
	return nil
}

func findFirstByClass(n *html.Node, tag, class string) *html.Node {
	if n.Type == html.ElementNode && n.Data == tag && hasClass(n, class) {
		return n
	}
	for c := n.FirstChild; c != nil; c = c.NextSibling {
		if found := findFirstByClass(c, tag, class); found != nil {
			return found
		}
	}
	return nil
}

func findFirstElement(n *html.Node, tag string) *html.Node {
	if n.Type == html.ElementNode && n.Data == tag {
		return n
	}
	for c := n.FirstChild; c != nil; c = c.NextSibling {
		if found := findFirstElement(c, tag); found != nil {
			return found
		}
	}
	return nil
}

func findAllElements(n *html.Node, tag string) []*html.Node {
	var out []*html.Node
	var walk func(*html.Node)
	walk = func(cur *html.Node) {
		if cur.Type == html.ElementNode && cur.Data == tag {
			out = append(out, cur)
		}
		for c := cur.FirstChild; c != nil; c = c.NextSibling {
			walk(c)
		}
	}
	walk(n)
	return out
}

func directChildren(n *html.Node, tag string) []*html.Node {
	var out []*html.Node
	for c := n.FirstChild; c != nil; c = c.NextSibling {
		if c.Type == html.ElementNode && c.Data == tag {
			out = append(out, c)
		}
	}
	return out
}

func nodeText(n *html.Node) string {
	var sb strings.Builder
	var walk func(*html.Node)
	walk = func(cur *html.Node) {
		if cur.Type == html.TextNode {
			sb.WriteString(cur.Data)
		}
		for c := cur.FirstChild; c != nil; c = c.NextSibling {
			walk(c)
		}
	}
	walk(n)
	return sb.String()
}

func cleanText(s string) string {
	return strings.Join(strings.Fields(strings.TrimSpace(s)), " ")
}
