// Flow serves a read-only copy of the built editor on one loopback origin.
// Models are optional. The launcher never opens a vault or receives note data.
package main

import (
	"context"
	"errors"
	"flag"
	"fmt"
	"io"
	"log"
	"net"
	"net/http"
	"os"
	"os/exec"
	"os/signal"
	"path/filepath"
	"runtime"
	"sync"
	"syscall"
	"time"
)

func main() {
	open := flag.Bool("open", false, "open Flow in a browser on macOS")
	ai := flag.Bool("with-ai", false, "start the installed local model")
	ensemble := flag.Bool("ensemble", false, "start local AI and the d1 decision model")
	flag.Parse()
	if flag.NArg() != 0 {
		flag.Usage()
		os.Exit(2)
	}
	if err := launch(*open, *ai, *ensemble); err != nil {
		fmt.Fprintln(os.Stderr, err)
		os.Exit(1)
	}
}

func launch(open, ai, ensemble bool) error {
	exe, err := os.Executable()
	if err != nil {
		return errInvalidBundle
	}
	exe, err = filepath.EvalSymlinks(exe)
	if err != nil {
		return errInvalidBundle
	}
	root := filepath.Dir(filepath.Dir(exe)) // <package>/bin/flow-<platform>
	files, err := loadAssets(filepath.Join(root, "dist"), ai, ensemble)
	if err != nil {
		return err
	}

	ctx, cancel := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM, syscall.SIGHUP)
	defer cancel()
	listener, err := net.Listen("tcp4", host)
	if err != nil {
		return errors.New("Cannot start Flow on " + host + ". Check if it is already open.")
	}
	server := &http.Server{
		Handler:                      files,
		DisableGeneralOptionsHandler: true,
		ReadHeaderTimeout:            5 * time.Second,
		ReadTimeout:                  10 * time.Second,
		WriteTimeout:                 30 * time.Second,
		IdleTimeout:                  60 * time.Second,
		MaxHeaderBytes:               16 << 10,
		ErrorLog:                     log.New(io.Discard, "", 0),
	}
	stopped := make(chan error, 1)
	go func() { stopped <- server.Serve(listener) }()
	fmt.Println("Flow is ready at " + origin + ". Leave this window open. Press Control-C to stop.")

	var models children
	if ai || ensemble {
		models.start(ctx, root, "Start-Flow-AI.command", "LFM3 Omni")
	}
	if ensemble {
		models.start(ctx, root, "Start-Flow-D1.command", "d1")
	}
	if open && runtime.GOOS == "darwin" {
		go openEditor(ctx)
	}

	select {
	case <-ctx.Done():
	case <-stopped:
		err = errors.New("Flow's local editor stopped unexpectedly.")
	}
	cancel()
	server.Close()
	models.stop(5 * time.Second)
	return err
}

// Omit user-wide LLAMA_ARG_* overrides, credentials and shell startup hooks.
func childEnv() []string {
	env := []string{"PATH=/usr/bin:/bin:/usr/sbin:/sbin"}
	for _, key := range []string{"HOME", "TMPDIR", "LANG"} {
		if value, ok := os.LookupEnv(key); ok {
			env = append(env, key+"="+value)
		}
	}
	return env
}

// Only signal process handles returned by Start. The model shell scripts exec
// their servers, so ownership never depends on which PID is using a port.
type children struct {
	procs []*os.Process
	wg    sync.WaitGroup
}

func (c *children) start(ctx context.Context, root, script, label string) {
	cmd := exec.Command("/bin/bash", filepath.Join(root, "scripts", script), "--managed")
	cmd.Env = childEnv()
	cmd.Dir = root
	cmd.Stdin, cmd.Stdout, cmd.Stderr = os.Stdin, os.Stdout, os.Stderr
	if err := cmd.Start(); err != nil {
		fmt.Fprintf(os.Stderr, "Cannot start %s. See docs/INSTALL.md.\n", label)
		return
	}
	c.procs = append(c.procs, cmd.Process)
	c.wg.Add(1)
	go func() {
		defer c.wg.Done()
		if err := cmd.Wait(); err != nil && ctx.Err() == nil {
			fmt.Fprintf(os.Stderr, "%s is unavailable. The editor stays open. Check docs/INSTALL.md.\n", label)
		}
	}()
}

func (c *children) stop(grace time.Duration) {
	if len(c.procs) == 0 {
		return
	}
	for _, p := range c.procs {
		p.Signal(syscall.SIGTERM)
	}
	done := make(chan struct{})
	go func() { c.wg.Wait(); close(done) }()
	select {
	case <-done:
	case <-time.After(grace):
		for _, p := range c.procs {
			p.Kill()
		}
		<-done
	}
}

func openEditor(ctx context.Context) {
	open := func(args ...string) error {
		cmd := exec.CommandContext(ctx, "/usr/bin/open", args...)
		cmd.Env = childEnv()
		return cmd.Run()
	}
	for _, browser := range []string{"Google Chrome", "Microsoft Edge"} {
		if open("-na", browser, "--args", "--app="+origin) == nil || ctx.Err() != nil {
			return
		}
	}
	fmt.Println("Use Chrome or Edge to open an Obsidian folder.")
	if open(origin) != nil && ctx.Err() == nil {
		fmt.Fprintln(os.Stderr, "Open "+origin+" in Chrome or Edge.")
	}
}
