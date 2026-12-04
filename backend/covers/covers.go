package covers

import (
	"archive/zip"
	"encoding/xml"
	"fmt"
	"io"
	"net/url"
	"os"
	"path"
	"path/filepath"
	"strings"
)

type epubContainer struct {
	Rootfiles []struct {
		FullPath string `xml:"full-path,attr"`
	} `xml:"rootfiles>rootfile"`
}

type opfPackage struct {
	Metadata struct {
		Title   string `xml:"title"`
		Creator string `xml:"creator"`
		Metas   []struct {
			Name    string `xml:"name,attr"`
			Content string `xml:"content,attr"`
		} `xml:"meta"`
	} `xml:"metadata"`
	Manifest struct {
		Items []struct {
			ID         string `xml:"id,attr"`
			Href       string `xml:"href,attr"`
			MediaType  string `xml:"media-type,attr"`
			Properties string `xml:"properties,attr"`
		} `xml:"item"`
	} `xml:"manifest"`
}

// ExtractEPUBCover extracts the cover image from an EPUB file and saves it under booksDir/covers/<bookID>.<ext>.
// Returns the saved file path, or empty string if no cover image was found.
func ExtractEPUBCover(epubPath, booksDir string, bookID uint) (string, error) {
	zr, err := zip.OpenReader(epubPath)
	if err != nil {
		return "", err
	}
	defer zr.Close()

	fileMap := make(map[string]*zip.File, len(zr.File))
	for _, f := range zr.File {
		fileMap[strings.TrimPrefix(path.Clean(f.Name), "/")] = f
	}

	containerFile, ok := fileMap["META-INF/container.xml"]
	if !ok {
		return "", fmt.Errorf("container.xml not found")
	}
	containerBytes, err := readZipFile(containerFile)
	if err != nil {
		return "", err
	}

	var container epubContainer
	if err := xml.Unmarshal(containerBytes, &container); err != nil || len(container.Rootfiles) == 0 {
		return "", fmt.Errorf("invalid container.xml")
	}

	opfPath := strings.TrimPrefix(path.Clean(container.Rootfiles[0].FullPath), "/")
	opfDir := path.Dir(opfPath)
	if opfDir == "." {
		opfDir = ""
	}

	opfFile, ok := fileMap[opfPath]
	if !ok {
		return "", fmt.Errorf("opf not found: %s", opfPath)
	}
	opfBytes, err := readZipFile(opfFile)
	if err != nil {
		return "", err
	}

	var pkg opfPackage
	if err := xml.Unmarshal(opfBytes, &pkg); err != nil {
		return "", err
	}

	// Find cover item ID from <meta name="cover" content="..."/>
	var coverID string
	for _, m := range pkg.Metadata.Metas {
		if strings.EqualFold(m.Name, "cover") && m.Content != "" {
			coverID = m.Content
			break
		}
	}

	var coverHref, coverMediaType string

	// Priority 1: properties="cover-image" (EPUB 3)
	for _, item := range pkg.Manifest.Items {
		if strings.Contains(item.Properties, "cover-image") && strings.HasPrefix(item.MediaType, "image/") {
			coverHref = item.Href
			coverMediaType = item.MediaType
			break
		}
	}

	// Priority 2: matching meta cover ID
	if coverHref == "" && coverID != "" {
		for _, item := range pkg.Manifest.Items {
			if item.ID == coverID && strings.HasPrefix(item.MediaType, "image/") {
				coverHref = item.Href
				coverMediaType = item.MediaType
				break
			}
		}
	}

	// Priority 3: heuristic on id or href containing "cover"
	if coverHref == "" {
		for _, item := range pkg.Manifest.Items {
			if !strings.HasPrefix(item.MediaType, "image/") {
				continue
			}
			idLow := strings.ToLower(item.ID)
			hrefLow := strings.ToLower(item.Href)
			if strings.Contains(idLow, "cover") || strings.Contains(hrefLow, "cover") || strings.Contains(hrefLow, "capa") {
				coverHref = item.Href
				coverMediaType = item.MediaType
				break
			}
		}
	}

	if coverHref == "" {
		return "", nil
	}

	decodedHref, err := url.PathUnescape(strings.SplitN(coverHref, "#", 2)[0])
	if err != nil {
		decodedHref = coverHref
	}
	zipImgPath := strings.TrimPrefix(path.Clean(path.Join(opfDir, decodedHref)), "/")
	imgFile, ok := fileMap[zipImgPath]
	if !ok {
		return "", fmt.Errorf("cover image %s not found in epub", zipImgPath)
	}

	imgBytes, err := readZipFile(imgFile)
	if err != nil {
		return "", err
	}

	ext := extFromMediaType(coverMediaType, zipImgPath)
	coversDir := filepath.Join(booksDir, "covers")
	if err := os.MkdirAll(coversDir, 0755); err != nil {
		return "", err
	}

	// Remove any older cover files for this book ID
	RemoveCoverFiles(booksDir, bookID)

	outPath := filepath.Join(coversDir, fmt.Sprintf("%d%s", bookID, ext))
	if err := os.WriteFile(outPath, imgBytes, 0644); err != nil {
		return "", err
	}
	return outPath, nil
}

// FindCoverFile returns the local cover file path for a book ID if it exists.
func FindCoverFile(booksDir string, bookID uint) string {
	coversDir := filepath.Join(booksDir, "covers")
	matches, err := filepath.Glob(filepath.Join(coversDir, fmt.Sprintf("%d.*", bookID)))
	if err != nil || len(matches) == 0 {
		return ""
	}
	return matches[0]
}

// RemoveCoverFiles deletes any local cover files for the given book ID.
func RemoveCoverFiles(booksDir string, bookID uint) {
	coversDir := filepath.Join(booksDir, "covers")
	matches, _ := filepath.Glob(filepath.Join(coversDir, fmt.Sprintf("%d.*", bookID)))
	for _, m := range matches {
		_ = os.Remove(m)
	}
}

func readZipFile(f *zip.File) ([]byte, error) {
	rc, err := f.Open()
	if err != nil {
		return nil, err
	}
	defer rc.Close()
	return io.ReadAll(io.LimitReader(rc, 15*1024*1024))
}

func extFromMediaType(mediaType, filename string) string {
	switch strings.ToLower(mediaType) {
	case "image/png":
		return ".png"
	case "image/webp":
		return ".webp"
	case "image/gif":
		return ".gif"
	case "image/jpeg", "image/jpg":
		return ".jpg"
	}
	ext := strings.ToLower(filepath.Ext(filename))
	if ext != "" {
		return ext
	}
	return ".jpg"
}
