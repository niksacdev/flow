package main

import (
	"bytes"
	"errors"
	"io"
	"net/http"
	"os"
	"path/filepath"
	"regexp"
	"strconv"
	"syscall"
)

const (
	host   = "127.0.0.1:4173"
	origin = "http://" + host + "/"
	// A normal release is a few MiB. Never load unbounded files into the launcher.
	maxAssetSize  = 16 << 20
	maxBundleSize = 64 << 20
)

var (
	assetName    = regexp.MustCompile(`^[a-zA-Z0-9_][a-zA-Z0-9_.-]*$`)
	contentTypes = map[string]string{
		".html":  "text/html; charset=utf-8",
		".js":    "text/javascript",
		".css":   "text/css",
		".txt":   "text/plain; charset=utf-8",
		".woff2": "font/woff2",
		".woff":  "font/woff",
		".svg":   "image/svg+xml",
		".webp":  "image/webp",
	}
	errInvalidBundle = errors.New("Flow could not load its built files. Reinstall the package or run npm run build from source.")
)

type asset struct {
	data []byte
	mime string
}

// The map is immutable once the listener is started. No request ever becomes
// a filesystem path. Do not use http.FileServer or serve directory listings.
type assets map[string]asset

func loadAssets(dir string, ai, ensemble bool) (assets, error) {
	info, err := os.Lstat(dir)
	if err != nil || !info.IsDir() {
		return nil, errInvalidBundle
	}
	dist, err := os.OpenRoot(dir)
	if err != nil {
		return nil, errInvalidBundle
	}
	defer dist.Close()

	files := assets{}
	remaining := maxBundleSize
	for _, folder := range []string{".", "assets"} {
		entry, err := dist.Lstat(folder)
		if folder == "assets" && errors.Is(err, os.ErrNotExist) {
			continue
		}
		if err != nil || !entry.IsDir() {
			return nil, errInvalidBundle
		}
		d, err := dist.Open(folder)
		if err != nil {
			return nil, errInvalidBundle
		}
		names, err := d.ReadDir(2049)
		d.Close()
		if (err != nil && err != io.EOF) || len(names) > 2048 {
			return nil, errInvalidBundle
		}
		for _, item := range names {
			name := item.Name()
			mime := contentTypes[filepath.Ext(name)]
			if mime == "" || !assetName.MatchString(name) {
				continue
			}
			path := filepath.Join(folder, name)
			data, err := readAsset(dist, path, remaining)
			if err != nil {
				return nil, err
			}
			remaining -= len(data)
			files["/"+path] = asset{data, mime}
		}
	}
	index := files["/index.html"]
	if !bytes.Contains(index.data, []byte("</head>")) {
		return nil, errInvalidBundle
	}
	if ai || ensemble {
		flags := `<meta name="dayleaf-local-ai" content="enabled">`
		if ensemble {
			flags += `<meta name="dayleaf-ensemble" content="enabled">`
		}
		index.data = bytes.Replace(index.data, []byte("</head>"), []byte(flags+"</head>"), 1)
		files["/index.html"] = index
	}
	files["/"] = index
	return files, nil
}

func readAsset(dist *os.Root, path string, remaining int) ([]byte, error) {
	info, err := dist.Lstat(path)
	if err != nil || !info.Mode().IsRegular() || info.Size() > maxAssetSize || info.Size() > int64(remaining) {
		return nil, errInvalidBundle
	}
	// Refuse links and special files, including a file swapped during startup.
	f, err := dist.OpenFile(path, os.O_RDONLY|syscall.O_NONBLOCK, 0)
	if err != nil {
		return nil, errInvalidBundle
	}
	defer f.Close()
	opened, err := f.Stat()
	if err != nil || !os.SameFile(info, opened) {
		return nil, errInvalidBundle
	}
	data := make([]byte, int(info.Size()))
	if _, err := io.ReadFull(f, data); err != nil {
		return nil, errInvalidBundle
	}
	return data, nil
}

func (files assets) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	h := w.Header()
	h.Set("X-Content-Type-Options", "nosniff")
	h.Set("Referrer-Policy", "no-referrer")
	h.Set("Cache-Control", "no-store")
	h.Set("X-Frame-Options", "DENY")
	h.Set("Permissions-Policy", "camera=(), microphone=(self), geolocation=()")
	if r.Host != host || (r.Method != http.MethodGet && r.Method != http.MethodHead) || r.ContentLength != 0 || len(r.TransferEncoding) != 0 {
		h.Set("Connection", "close")
		w.WriteHeader(http.StatusForbidden)
		return
	}
	// Match the original request target, without URL decoding, query stripping
	// or redirecting paths. Only the exact names loaded at startup are valid.
	file, ok := files[r.RequestURI]
	if !ok {
		w.WriteHeader(http.StatusNotFound)
		return
	}
	h.Set("Content-Type", file.mime)
	h.Set("Content-Length", strconv.Itoa(len(file.data)))
	w.WriteHeader(http.StatusOK)
	if r.Method == http.MethodGet {
		_, _ = w.Write(file.data)
	}
}
