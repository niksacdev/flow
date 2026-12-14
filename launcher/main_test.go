package main

import (
	"context"
	"os"
	"path/filepath"
	"testing"
	"time"
)

func TestManagedModels(t *testing.T) {
	root := t.TempDir()
	scripts := filepath.Join(root, "scripts")
	if err := os.Mkdir(scripts, 0700); err != nil {
		t.Fatal(err)
	}
	t.Setenv("HOME", root)
	t.Setenv("LLAMA_ARG_HOST", "unsafe")
	t.Setenv("FAKE_CREDENTIAL", "do not inherit")
	t.Setenv("BASH_ENV", filepath.Join(root, "hook"))
	write(t, filepath.Join(root, "hook"), "exit 1")

	// Stand-ins for a model that exits cleanly and one that ignores SIGTERM.
	write(t, filepath.Join(scripts, "normal.command"), `
set -e
[[ "$1" == --managed && "$#" == 1 && "$HOME" -ef . ]]
[[ "$PATH" == /usr/bin:/bin:/usr/sbin:/sbin ]]
[[ -z "$FAKE_CREDENTIAL" && -z "$LLAMA_ARG_HOST" ]]
trap 'echo stopped > normal.stopped; exit 0' TERM
echo ready > normal.ready
while true; do sleep 0.02; done
`)
	write(t, filepath.Join(scripts, "stubborn.command"), `
trap '' TERM
echo ready > stubborn.ready
exec /bin/sleep 30
`)
	ctx, cancel := context.WithCancel(context.Background())
	var models children
	defer func() {
		cancel()
		models.stop(time.Second)
	}()
	for _, name := range []string{"normal", "stubborn"} {
		models.start(ctx, root, name+".command", name)
		deadline := time.Now().Add(3 * time.Second)
		for {
			if _, err := os.Stat(filepath.Join(root, name+".ready")); err == nil {
				break
			}
			if time.Now().After(deadline) {
				t.Fatalf("%s did not start with the expected environment and arguments", name)
			}
			time.Sleep(10 * time.Millisecond)
		}
	}
	cancel()
	models.stop(300 * time.Millisecond)
	if _, err := os.Stat(filepath.Join(root, "normal.stopped")); err != nil {
		t.Error("graceful termination did not run")
	}
	for _, proc := range models.procs {
		if err := proc.Signal(os.Interrupt); err != os.ErrProcessDone {
			t.Errorf("child was not reaped: %v", err)
		}
	}
}
