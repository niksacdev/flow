package main

import (
	"fmt"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"testing"
)

const html = "<html><head></head><body>Flow</body></html>"

func write(t *testing.T, file, data string) {
	t.Helper()
	if err := os.WriteFile(file, []byte(data), 0600); err != nil {
		t.Fatal(err)
	}
}

func bundle(t *testing.T) string {
	t.Helper()
	root := t.TempDir()
	if err := os.Mkdir(filepath.Join(root, "assets"), 0700); err != nil {
		t.Fatal(err)
	}
	write(t, filepath.Join(root, "index.html"), html)
	write(t, filepath.Join(root, "assets/entry-A_1.js"), "console.log('fixture')")
	return root
}

func serve(files assets, method, path string) *httptest.ResponseRecorder {
	r := httptest.NewRequest(method, path, nil)
	r.Host = host
	w := httptest.NewRecorder()
	files.ServeHTTP(w, r)
	return w
}

func TestImmutableAssets(t *testing.T) {
	dir := bundle(t)
	files, err := loadAssets(dir, false, false)
	if err != nil {
		t.Fatal(err)
	}
	write(t, filepath.Join(dir, "index.html"), "changed")
	write(t, filepath.Join(dir, "new.txt"), "unexpected")
	if err := os.Remove(filepath.Join(dir, "assets/entry-A_1.js")); err != nil {
		t.Fatal(err)
	}
	for i := 0; i < 8; i++ {
		t.Run(fmt.Sprint(i), func(t *testing.T) {
			t.Parallel()
			for _, path := range []string{"/", "/index.html", "/assets/entry-A_1.js"} {
				expected, mime := html, "text/html; charset=utf-8"
				if strings.HasSuffix(path, ".js") {
					expected, mime = "console.log('fixture')", "text/javascript"
				}
				for _, method := range []string{"GET", "HEAD"} {
					w := serve(files, method, path)
					if w.Code != http.StatusOK || (method == "GET" && w.Body.String() != expected) || (method == "HEAD" && w.Body.Len() != 0) {
						t.Fatalf("%s %s: %d %q", method, path, w.Code, w.Body.String())
					}
					for k, v := range map[string]string{
						"Content-Type":           mime,
						"Content-Length":         strconv.Itoa(len(expected)),
						"Cache-Control":          "no-store",
						"X-Content-Type-Options": "nosniff",
						"Referrer-Policy":        "no-referrer",
						"Permissions-Policy":     "camera=(), microphone=(self), geolocation=()",
						"X-Frame-Options":        "DENY",
					} {
						if got := w.Header().Get(k); got != v {
							t.Errorf("%s = %q, want %q", k, got, v)
						}
					}
				}
			}
			if serve(files, "GET", "/new.txt").Code != http.StatusNotFound {
				t.Error("served file added after boot")
			}
		})
	}
}

func TestModelFlags(t *testing.T) {
	dir := bundle(t)
	for _, ai := range []bool{false, true} {
		for _, ensemble := range []bool{false, true} {
			files, err := loadAssets(dir, ai, ensemble)
			if err != nil {
				t.Fatal(err)
			}
			index := serve(files, "GET", "/").Body.String()
			expected := map[string]bool{"dayleaf-local-ai": ai || ensemble, "dayleaf-ensemble": ensemble}
			for key, enabled := range expected {
				tag := `<meta name="` + key + `" content="enabled">`
				if strings.Contains(index, tag) != enabled {
					t.Fatalf("ai=%t ensemble=%t: %s", ai, ensemble, index)
				}
			}
		}
	}
}

func TestRejectUnknownPathsAndWrites(t *testing.T) {
	dir := bundle(t)
	for _, name := range []string{"private.md", "hidden.js.map", ".env.txt", "note name.txt"} {
		write(t, filepath.Join(dir, name), "secret")
	}
	files, err := loadAssets(dir, false, false)
	if err != nil {
		t.Fatal(err)
	}
	for _, path := range []string{"/private.md", "/hidden.js.map", "/.env.txt", "/note%20name.txt", "/assets/", "//index.html", "/../index.html", "/assets/../index.html", "/index.html?x", "/%69ndex.html", "http://" + host + "/"} {
		if w := serve(files, "GET", path); w.Code != http.StatusNotFound || w.Body.Len() != 0 {
			t.Errorf("served %s", path)
		}
	}
	for _, tc := range []struct{ method, authority, body string }{
		{"POST", host, "data"}, {"OPTIONS", host, ""}, {"PUT", host, ""}, {"DELETE", host, ""},
		{"GET", "localhost:4173", ""}, {"GET", "127.0.0.1", ""}, {"HEAD", "example.org:4173", ""}, {"GET", host, "payload"},
	} {
		r := httptest.NewRequest(tc.method, "/", strings.NewReader(tc.body))
		r.Host = tc.authority
		w := httptest.NewRecorder()
		files.ServeHTTP(w, r)
		if w.Code != http.StatusForbidden || w.Body.Len() != 0 || w.Header().Get("Access-Control-Allow-Origin") != "" {
			t.Errorf("accepted %+v", tc)
		}
	}
}

func TestRejectIncompleteAndLinkedBundles(t *testing.T) {
	outside := bundle(t)
	for _, target := range []string{".", "index.html", "assets", "assets/entry-A_1.js"} {
		t.Run(target, func(t *testing.T) {
			dir := t.TempDir()
			path := filepath.Join(dir, target)
			if target == "." {
				path = filepath.Join(dir, "dist")
				dir = path
			}
			if target == "assets/entry-A_1.js" {
				if err := os.Mkdir(filepath.Join(dir, "assets"), 0700); err != nil {
					t.Fatal(err)
				}
			}
			if strings.HasPrefix(target, "assets") {
				write(t, filepath.Join(dir, "index.html"), html)
			}
			if err := os.Symlink(filepath.Join(outside, target), path); err != nil {
				t.Fatal(err)
			}
			if _, err := loadAssets(dir, false, false); err == nil {
				t.Error("accepted symlink")
			}
		})
	}
	dir := t.TempDir()
	if _, err := loadAssets(dir, false, false); err == nil {
		t.Error("missing index")
	}
	write(t, filepath.Join(dir, "index.html"), "")
	if _, err := loadAssets(dir, true, false); err == nil {
		t.Error("incomplete index")
	}
	root := bundle(t)
	if err := os.Truncate(filepath.Join(root, "index.html"), maxAssetSize+1); err != nil {
		t.Fatal(err)
	}
	if _, err := loadAssets(root, false, false); err == nil {
		t.Error("oversized asset")
	}
}
